# Живые острова и арены: ролики Kling 4.0 (14.11.2026)

Хозяин игры: «сделай анимацию для всех островов и с меню и с боя, с качественным промтом, чтобы выглядело красиво,
приятно, презентабельно, в стилистике бота, не иишно и через Kling 4.0». Шестнадцать роликов-петель: восемь островов на
арене (`public/islands/<id>.mp4`, 1280×720) и восемь арен в бою (`public/battle/<id>.mp4`, 1024×1536). В игре их
показывают `liveLoops` и `stageLoop` (fx.js).

## Арены боя и острова: исходные ролики (15.11.2026)

Хозяин игры посмотрел сборку и сказал: «давай для арен оставим исходные видосы килинга, а не твои обрезки», а через
несколько часов то же про острова: «поставь на острова исходные видосы килинга, а не твои обрезки». С этого дня и ролик
арены боя (`public/battle/<id>.mp4`), и ролик острова на арене (`public/islands/<id>.mp4`) — тот же дубль Kling, что
был, но целиком: `tools/motion-raw.py` ничего из него не вырезает. Движется всё, что двигал генератор: пол, блики, круги
на камне арены сакуры, «позёмка» оазиса; камера неоновой арены отъезжает, как в ролике; лодки пляжного и неонового
островов плывут. «Дыры» из `live-zones.json` роликам островов и арен больше не нужны. Обложки баннеров по-прежнему
собирает `motion-live.py`.

Что `motion-raw.py` всё же делает: ставит ролик на место картинки (арена снята с середины 9:16, по бокам остаётся
картинка), один раз на весь ролик совмещает его с картинкой и подгоняет общий тон (ролик проявляется поверх картинки),
отбрасывает кадры, не похожие на картинку (ледяная арена начинается тёмной сценой), и замыкает петлю: последние 12
кадров наплывом переходят в первые.

| Арена | Петля | Вес |
| --- | --- | --- |
| новички | 109 кадров, 4,5 с | 898 КБ |
| пляж | 109 кадров, 4,5 с | 936 КБ |
| неон | 109 кадров, 4,5 с | 865 КБ |
| сакура | 109 кадров, 4,5 с | 561 КБ |
| лёд | 89 кадров, 3,7 с — первые 20 кадров (тёмная сцена) отброшены | 483 КБ |
| оазис | 109 кадров, 4,5 с | 641 КБ |
| небесный | 109 кадров, 4,5 с | 593 КБ |
| Олимп | 109 кадров, 4,5 с | 639 КБ |

Все восемь — 5,5 МБ (было 4,9). Адрес ролика в `stageLoop` (fx.js) — `?v=2`. Резкость: ролик 720×1280 растянут до
864×1536, мелкий рисунок чуть мягче картинки — в прежней сборке он возвращался из картинки, здесь нет.

```
python tools/motion-raw.py --still public/battle/<id>.webp --clip <ролик Kling>.mp4 --out public/battle/<id>.mp4 --region 0.078125,0,0.921875,1
```

### Острова

Ролик острова снят со всей картинки 1280×720: `--region` не нужен, растягивать ролик не приходится. Наплыв на стыке
петли подобран по ролику. Где движение быстрое (волны, кроны, огни), хватает полсекунды: двоится недолго. Где ролик
течёт медленно, а конец на начало не похож, короткий наплыв виден как рывок раз в петлю — там он длинный
(`--fade 24…30`), и стоячее начало ролика целиком уходит в наплыв.

| Остров | Петля | Наплыв, кадров | Вес | Что в ролике |
| --- | --- | --- | --- | --- |
| новички | 109 кадров, 4,5 с | 12 | 747 КБ | идёт ровно |
| пляж | 109 кадров, 4,5 с | 12 | 910 КБ | лодка за ролик уплывает влево: на стыке она полсекунды двоится и встаёт на прежнее место |
| неон | 109 кадров, 4,5 с | 12 | 624 КБ | катер плывёт и на стыке возвращается так же |
| сакура | 109 кадров, 4,5 с | 12 | 606 КБ | идёт ровно |
| лёд | 91 кадр, 3,8 с | 30 | 406 КБ | сияние перетекает, к концу на небе проступают звёзды — стык растворяется за 1,25 с |
| оазис | 97 кадров, 4,0 с | 24 | 873 КБ | ролик стоит первые 0,7 с и затихает к концу: ветер приходит порывом |
| небесный | 97 кадров, 4,0 с | 24 | 493 КБ | Kling отдал ролик «через кадр»: 15 шагов из 120 почти стояли — выровнен `--even` |
| Олимп | 97 кадров, 4,0 с | 24 | 431 КБ | полторы секунды тихо, двухсекундный порыв (лепестки, ткань), снова тихо |

Все восемь — 5,0 МБ (было 5,2). Адрес ролика в `data-loop` (app.js) — `?v=5`. Проверка в игре — стенд Claude
(`livecheck_kit.py arena`): на всех восьми островах ролик включился и играет. Ход каждого ролика — `cadence.py` там же:
шесть идут ровно; у оазиса и Олимпа «рывки» по этой мерке — тихие секунды самого ролика, а не стоп-кадры.

```
python tools/motion-raw.py --still public/islands/<id>.webp --clip <ролик Kling>.mp4 --out public/islands/<id>.mp4 [--fade 24] [--even]
```

Тогда же картинка острова на арене перестала ездить за пальцем («убери движение камеры на островах, когда касаешься»):
`fx.parallax` остался только у обложки баннера.

Всё, что ниже про сборку («дыры», отрезанные стоячие концы, таблица петель), описывает сборку 14.11.2026 — она
осталась в истории ветки; заявки и причуды генератора те же.

## Как снято

- Модель `kling4_0` (Higgsfield), 720p, 5 с. Безлимита у неё нет: 11,25 кредита за ролик. Всего снято 29 роликов
  (326 кредитов): 4 пробы, 16 первых дублей и 9 пересъёмов; в игре — 16 из них.
- **Режим — `reference-to-video`**, картинка — образцом (`image_references`), как снимал сам хозяин игры. Ход ровный,
  первый кадр обычно совпадает с картинкой.
- Режим `image-to-video` (первый кадр, с последним или без) не брать: вертикальный ролик арены в нём дважды из двух вышел
  «через два» — поза меняется на каждом третьем кадре, между ними кадр стоит. Хозяин игры увидел сразу: «ты сгенил видос
  со стоп-кадрами, а у меня их не было». Горизонтальный остров новичков в этом режиме (первый кадр = последний) вышел
  ровным — он и стоит в игре; остальные пятнадцать — по образцу.
- Острова — 16:9, на вход сама картинка игры 1280×720. Арены — 9:16: у Kling нет 2:3, поэтому на вход идёт середина
  картинки арены (864 из 1024 точек по ширине, 1080×1920); боковые полосы по 80 точек в ролике — сама картинка, на
  телефонах они и так за краем экрана.
- Что режим «по образцу» делает не так. Сборка это ловит или чинит, но смотреть надо каждый ролик — и второй дубль не
  обязательно лучше первого:
  - стоит в начале или в конце: у шести первых дублей из шестнадцати 0,5–1,9 с ролика почти неподвижны (движение в
    8–20 раз медленнее остального) — стоячее отрезается, петля выходит короче;
  - может начаться не с картинки: ледяная арена оба раза из двух началась тёмной сценой и пришла к картинке за
    секунду (второй дубль, он в игре) или только к концу ролика (первый) — такие кадры отбрасываются;
  - двигает камеру, хотя в заявке она «locked»: неоновая арена оба раза из двух — камера отъезжает. Кадры ставятся
    на место по дальнему плану, но всё ближнее (плитка пола, скамейка, клумба, автомат, дом слева) ползёт относительно
    города до десятка точек — ближний план объявлен «дырой» (`tools/prompts/live-zones.json`): там стоит картинка,
    живым остался дальний план;
  - дорисовывает своё: на арене сакуры строка «вода в каменной чаше рябит» дала круги по всему каменному полу, а
    без неё, со словами «гирлянда бумажных фонарей качается», появилась новая гирлянда, которой на картинке нет.
    Взят дубль с кругами: пол — «дыра», поверх проходят только лепестки. На острове оазиса во втором дубле по озеру
    пошли круги — остался первый. «Позёмка» на песке арены оазиса вышла тёмными пятнами посреди пола — «дыра»;
  - уводит то, что плывёт: лодка неонового острова уезжает на 140 точек — «дыра»;
  - туман закрывает картинку: «thin cold mist drifts over the frozen lake» затянул всё озеро — строку убрал;
  - нарисованную тушью воду не оживляет: каскады ручья на острове сакуры стоят в обоих дублях, как ни проси.
- Проверка ролика до сборки: `cadence.py` (ровный ли ход) и `rawcheck.py` (кадры против входной картинки и карта
  «что двигалось») — стенд Claude, `E:\uwu-trial\islands\kling`; заявки, которые ушли в генератор, — `sent.py` там же,
  ролики всех дублей — `clips/` и `clips/old/`, мастера петель без потерь — `master/`.

## Заявка

Основа — заявка хозяина игры («premium-quality living anime environment…»). Добавлено: неподвижная камера и неизменный
свет отдельными блоками (в его пробе небо за 8 секунд ушло из оранжевого в фиолетовое), список того, что стоит, и запрет
стоп-кадров. Общая часть:

```
Animate this image as a premium living background for a 2D anime game, with elegant, natural, hand-crafted motion. Preserve the illustration exactly: the same clean ink linework, flat cel shading, halftone tones, colors, composition, perspective and every object.

CAMERA - ABSOLUTELY STATIC: locked in place. No zoom, no pan, no tilt, no parallax, no shake. Every frame stays perfectly aligned with the source image.

LIGHT AND COLOR - UNCHANGED: the time of day, sky colors and lighting stay exactly the same from the first frame to the last. No sunset progression, no darkening, no color shift.

ANIMATION DETAILS:
- <что движется - по строке на предмет>

STILL ELEMENTS: <что стоит> stay completely motionless and structurally unchanged.
[арены] The wide empty floor in the lower two thirds of the picture stays completely still and empty: nothing moves on it, nothing appears on it.
[своё у ролика]

FEEL: like a hand-animated background from a polished anime game - subtle, smooth, calm motion at a full, fluid frame rate; every moving element keeps its own gentle rhythm. Nothing exaggerated or chaotic.

STRICT RULES: do not redraw or reinterpret the artwork. No new objects, characters, animals, text or effects. No 3D look, no photorealism, no added glow or lens flares. No morphing, warping, melting details, wobbling outlines, flickering textures or shape changes. No held frames, no stutter, no freeze frames.

SEAMLESS LOOP: all motion is continuous and cyclic from the first frame to the last, so the clip can loop as a background.
```

Строка о цветах и траве на переднем плане должна требовать движения прямо («sway gently but clearly… they visibly move the
whole time») и стоять первой: со словами «stir slightly» цветы в ролике стоят («просто добавь анимацию цветочкам ещё»;
остров Олимпа так и вышел в первом дубле — розы не шелохнулись).

### Острова

**Остров новичков** (`rookie`) — в игре проба (image-to-video, первый кадр = последний)

- The sea moves with small soft waves; the sun's reflection shimmers and ripples on the water.
- Tiny foam moves along the rocky shore; the small wooden boat rocks very slightly.
- Clouds drift very slowly.
- Cherry blossom petals fall and drift slowly through the air at different depths; the blossoms on the branch stir gently.
- The paper lanterns and wind chimes of the pavilion sway very slightly; its fabric curtains ripple softly.
- The warm light of all lanterns glows with a soft living flicker.
- Grass and clover flowers in the foreground sway gently and asynchronously in a light breeze.

Стоит: The pavilion, fence, stone path, stone walls, rocks, lantern posts and distant mountains.

**Пляжный** (`beach`)

- Waves roll softly onto the sand; white foam slides up the beach and back.
- The water of the bay shimmers; the sun's reflection ripples on the sea.
- The sailboat rocks very slightly on the water.
- Palm fronds sway gently in a light sea breeze.
- The white curtains and the lantern garland of the beach hut sway softly; the lanterns glow with a soft flicker.
- The two torch flames flicker naturally.
- Hibiscus leaves and flowers in the foreground stir slightly.
- Clouds drift very slowly.

Стоит: The hut, pier, lighthouse, rocks, canoe, surfboard, shells and sand.

**Неоновый город** (`neon`)

- The reflections of the city lights shimmer and ripple on the dark water.
- City windows and neon signs twinkle softly, a few at a time; the glowing ring above the tower pulses very gently.
- The small boat rocks slightly; its wake ripples.
- The promenade lanterns glow with a soft flicker; their reflections on the wet tiles shimmer.
- Pink blossom petals drift slowly down from the branches in the upper left; blossoms and leaves stir gently.
- Thin clouds drift very slowly across the night sky.

Стоит: All buildings, the monorail and its train, the Ferris wheel, the bridge, the railing, the bench and the moon.

**Сакура** (`sakura`) — в игре второй дубль

- The stream in the lower left flows continuously and clearly: its two small cascades pour with white foam, ripples run across the dark water toward the viewer and the moonlight shimmers on it. The distant waterfall on the left cliff falls steadily.
- The floating lanterns on the water bob very slightly; their reflections ripple.
- Cherry blossom petals fall slowly through the air at different depths; a few slide down the stone stairs.
- All shrine lanterns glow with a soft living flicker.
- The blossom-laden branches stir gently; the paper streamers on the shrine rope sway slightly.
- Red spider lilies and ferns in the foreground sway gently but clearly.

Стоит: The torii gate, shrine buildings, stairs, red bridge, stone lanterns, rocks and the moon.

**Ледяной дворец** (`ice`) — в игре второй дубль

- The green aurora slowly waves, flows and shimmers across the night sky the whole time.
- Stars twinkle softly.
- Light snowflakes drift down slowly at different depths across the whole picture.
- The lantern flames along the stairs flicker warmly; their glow glimmers on the snow.
- Tiny sparkles glint here and there on the ice crystals and on the ice palace.

Стоит: The ice palace, the frozen waterfall (it is solid ice and does not flow), the boat, the stairs, rocks, fir trees and the moon. Ещё: The frozen lake keeps exactly the same look as in the image: its dark clear surface, cracks and reflections do not change, and no fog, mist or haze ever appears over it.

**Пустынный оазис** (`oasis`)

- The turquoise water ripples gently; golden reflections of the low sun shimmer on it.
- The small boat rocks very slightly.
- Palm fronds sway gently in a warm breeze.
- The striped tent fabric flutters softly; the lanterns on the poles sway slightly and glow with a soft flicker.
- Pink flowers and grasses in the foreground stir gently.
- Thin wisps of sand drift over the dune crests.
- Clouds drift very slowly.

Стоит: The domed pavilion, red cliffs, rocks, dunes, clay jars and cushions.

**Небесный остров** (`sky`)

- The waterfalls pour down continuously with smooth flowing water and soft mist at the bottom.
- The clouds below and behind the island drift slowly; thin wind streaks slide slowly across the blue sky.
- The small floating rocks hover up and down almost imperceptibly.
- The golden flags on the towers wave softly.
- Pink petals drift slowly from the blossom tree; its crown stirs gently.
- The white flowers and grass in the foreground sway softly; the low sun's rays shimmer subtly.

Стоит: The castle, golden domes, gate, stairs, marble bridge and the main island.

**Олимп красоты** (`olympus`) — в игре второй дубль

- The red and pink roses and their leaves in the lower left corner and on the column at the left edge sway gently but clearly in the breeze, each with its own rhythm; they visibly move the whole time. The roses in the golden urns along the stairs and the laurel branches on the steps stir too.
- The two waterfalls on the left pour continuously and clearly with white foam and soft mist at the bottom.
- The flames of the golden braziers flicker naturally; the lanterns glow with a soft flicker.
- The sea shimmers; the setting sun's reflection ripples on it.
- The red drapes between the columns sway gently.
- Rose petals drift slowly through the air and across the steps.
- Clouds drift very slowly.

Стоит: The temple, columns, marble stairs, balustrades, urns, aqueduct and distant temples.

### Арены

**Остров новичков** (`rookie`) — в игре третий дубль (цветы первой строкой)

- The clover flowers and the grass at the bottom of the picture and along both edges of the stone path sway gently but clearly in the breeze, each stem with its own rhythm; they visibly move the whole time.
- Cherry blossom petals fall slowly from the tree in the upper right; its blossoms stir gently.
- The sea in the upper left moves with small soft waves; the sun's reflection shimmers on the water.
- The paper lanterns and wind chimes of the pavilion sway very slightly; its fabric curtains ripple softly.
- All lanterns glow with a soft living flicker.
- Clouds drift very slowly.

Стоит: The pavilion, fence, stone walls, lantern posts, rocks and tree trunk.

**Пляжный** (`beach`)

- The hibiscus flowers and tropical leaves at the left edge and in the lower right corner sway gently but clearly in the breeze, each with its own rhythm; they visibly move the whole time.
- Waves roll softly onto the shore at the top; white foam slides up the sand and back.
- The sea shimmers; the sun's reflection ripples.
- The sailboat rocks very slightly.
- Palm fronds sway gently in a light breeze.
- The curtains and lantern garland of the beach hut sway softly.
- The two torch flames on the right flicker naturally.
- Clouds drift very slowly.

Стоит: The hut, pier, lighthouse, rocks, canoe, surfboard, shells and starfish.

**Неоновый город** (`neon`)

- The pink flowers and leaves in the planter on the left and the palm on the right sway gently but clearly in the night breeze; they visibly move the whole time.
- The blossom branches in the upper left stir gently and shed pink petals that drift slowly down.
- The reflections of the city lights shimmer and ripple on the dark water.
- City windows and neon signs twinkle softly; the glowing ring above the tower pulses very gently.
- The small boat rocks slightly.
- The lanterns along the railing glow with a soft flicker; the vending machine and the heart sign glow with a faint steady pulse.

Стоит: All buildings, the monorail and its train, the Ferris wheel, the bridge, the railing, the bench and the moon.

**Сакура** (`sakura`) — в игре второй дубль

- The blossom-laden cherry branches in both upper corners sway gently but clearly in the night breeze the whole time and shed petals that fall slowly at different depths.
- The red spider lilies and ferns in both lower corners and along the right edge sway gently but clearly, each with its own rhythm; they visibly move the whole time.
- The warm light inside the shrine and all stone lanterns glow with a clearly visible soft flicker.
- The row of red-and-white paper lanterns sways slightly; the paper streamers on the shrine rope sway.
- The water in the stone basin on the left ripples.

Стоит: The shrine, torii gate, steps, red fence, stone lanterns, tree trunk and the moon.

**Ледяной дворец** (`ice`) — в игре второй дубль

- The green aurora slowly waves, flows and shimmers across the night sky the whole time.
- Stars twinkle softly.
- Light snowflakes drift down slowly in the upper part of the picture.
- All lantern flames flicker warmly; their glow glimmers on the snow.
- Tiny sparkles glint here and there on the ice crystals and on the ice palace.
- The frosted bushes in the lower corners quiver gently in the cold wind.
- Moonlight shimmers faintly on the distant water.

Стоит: The ice palace, the frozen waterfall (solid ice, it does not flow), the boat, the stairs, crystals, fir trees, snow and the moon. Ещё: The clip looks exactly like the image from its very first frame: the same brightness and colors, the same bright pale-blue ice floor. It never starts darker and never fades in.

**Пустынный оазис** (`oasis`) — в игре второй дубль

- The red and pink flowers and their green leaves in the lower right corner and at the right edge sway gently but clearly in the warm breeze, each with its own rhythm; they visibly move the whole time.
- Palm fronds sway gently.
- The strip of turquoise water in front of the temple ripples gently; reflections of light shimmer on it.
- Thin wisps of sand drift low over the ground near the edges.
- Clouds drift very slowly across the sunset sky.

Стоит: The temple, its domes, the stone pharaoh statues, columns, sphinx, clay jars, rocks and cliffs.

**Небесный остров** (`sky`)

- The white flowers and the ivy on the balustrade arches sway gently but clearly in the wind, each with its own rhythm; they visibly move the whole time.
- The waterfall on the floating island pours down continuously with smooth flowing water and soft mist.
- The clouds around and below the terrace drift slowly.
- The small floating rocks hover up and down almost imperceptibly.
- Pink petals drift slowly from the blossom tree; its crown stirs gently.
- The low sun's rays shimmer subtly.

Стоит: The castle, bridge, balustrade, golden posts and the marble terrace.

**Олимп красоты** (`olympus`) — в игре второй дубль

- The red roses and their leaves in all urns and bushes along both edges sway gently but clearly in the breeze, each with its own rhythm; they visibly move the whole time. The laurel branches in the lower corners stir.
- The flames of all golden braziers flicker naturally.
- The sea between the columns shimmers; the setting sun's reflection ripples on it.
- The red drapes between the columns sway very gently.
- A few rose petals drift slowly through the air near the edges.
- Clouds drift very slowly.

Стоит: The colonnade, columns, balustrade, urns, pedestals and distant temples.

## Сборка петли

```
python tools/motion-live.py --still public/islands/beach.webp --clip beach.mp4 --out public/islands/beach.mp4
python tools/motion-live.py --still public/battle/beach.webp --clip beach-9x16.mp4 --region 0.078125,0,0.921875,1 --out public/battle/beach.mp4
python tools/motion-live.py … --zones tools/prompts/live-zones.json --zone stage-sakura   # «дыры»: полы сакуры, неона и оазиса, лодка
python tools/motion-live.py … --fade 30                                                  # лёд: сияние перетекает, стык — долгим наплывом
python tools/motion-live.py … --master beach.mkv [--remaster]                            # мастер без потерь; потом только пережать
```

Сырой ролик в игру не идёт: он не цикличен, уводит цвет и мягче картинки. `tools/motion-live.py` (шаги — в его описании)
оставляет картинку игры неподвижной и берёт из ролика только то, что по-настоящему движется; цвет прибивает к картинке;
петлю режет там, где живые места в двух моментах похожи больше всего, и замыкает наплывом. Ключевой кадр в файле один,
качество кадров выровнено (`ipratio=1`), трём последним кадрам битрейт поднят вдвое (кодек сжимает хвост хуже
середины) — чтобы на повторе петли живые места не «щёлкали»; H.264 High, уровень 4.0.

Что вышло:

| Ролик | Петля | Кадров в секунду | Живого в кадре | Шов / обычный шаг | Вес |
| --- | --- | --- | --- | --- | --- |
| остров · Остров новичков | 4,4 с | 24 | 30% | 10,1 / 5,9 (×1,7) | 853 КБ |
| остров · Пляжный | 4,2 с | 23,8 | 42% | 9,8 / 7,1 (×1,4) | 962 КБ |
| остров · Неоновый город | 4,4 с | 23,8 | 23% | 7,7 / 4,8 (×1,6) | 632 КБ |
| остров · Сакура | 4,2 с | 24 | 25% | 10,1 / 5,7 (×1,8) | 668 КБ |
| остров · Ледяной дворец | 3,6 с | 23,8 | 25% | 5,2 / 1,9 (×2,7) | 528 КБ |
| остров · Пустынный оазис | 2,6 с | 24 | 45% | 14,0 / 9,7 (×1,4) | 773 КБ |
| остров · Небесный остров | 4,0 с | 24 | 25% | 5,2 / 3,4 (×1,5) | 437 КБ |
| остров · Олимп красоты | 4,4 с | 23,6 | 16% | 5,4 / 5,8 (×0,9) | 438 КБ |
| арена · Остров новичков | 3,7 с | 23,8 | 25% | 10,3 / 7,2 (×1,4) | 932 КБ |
| арена · Пляжный | 4,4 с | 24 | 28% | 8,9 / 6,9 (×1,3) | 964 КБ |
| арена · Неоновый город | 2,8 с | 24 | 16% | 6,7 / 5,1 (×1,3) | 500 КБ |
| арена · Сакура | 4,4 с | 24 | 6% | 5,7 / 2,7 (×2,1) | 552 КБ |
| арена · Ледяной дворец | 3,2 с | 24 | 7% | 5,3 / 2,1 (×2,6) | 447 КБ |
| арена · Пустынный оазис | 3,0 с | 24 | 12% | 9,9 / 6,4 (×1,6) | 514 КБ |
| арена · Небесный остров | 4,4 с | 24 | 15% | 5,4 / 1,7 (×3,1) | 522 КБ |
| арена · Олимп красоты | 3,2 с | 24 | 15% | 5,3 / 4,1 (×1,3) | 602 КБ |

Всего 10,1 МБ. «Шов» — средняя разница последнего кадра петли с первым в живых местах готового ролика, «обычный шаг» — двух
соседних кадров посреди петли (из 255). Шов — от 0,9 до 3,1 шага; что сверх шага — шум сжатия: у последнего кадра и у ключевого
он разный, и убирается это только битрейтом (crf 20 вместо 25 — вес в 1,7 раза больше, шов меньше на пятую часть). В
стоячих местах шов — 0,2–0,8 из 255. Больше всего отношение там, где само движение медленное: сияние на льду, облака
небесной арены.

## Нагрузка

Стенд Claude (`E:\uwu-trial\islands\livecheck.py`), Chrome, экран 390×844 ×3, пляжный остров (самые тяжёлые ролики).

| Что | С роликом | Без ролика |
| --- | --- | --- |
| Арена, главный поток при ×4 CPU | 7,7 мс/с | 5,6 мс/с |
| Бой в ожидании хода, главный поток при ×4 CPU | 12,4 мс/с | 7,8 мс/с |
| Арена, процессорное время всех процессов браузера за 10 с | 6,4–6,5 с | 5,4–5,5 с |
| Бой, то же | 4,3–4,4 с | 3,5–3,9 с |

Пересчётов стилей ролик не добавляет (0 в секунду и там и там), кадров ролика в бою потеряно 2 из 454. На ПК ролик стоит
0,05–0,1 ядра (стенд рисует 240 кадров в секунду, поэтому и без ролика числа большие). На телефоне его декодирует
видеочип; нагрев на настоящем телефоне не мерился. Ролик арены — отступление от правила «пока игрок думает, в бою не
движется ничего», по слову хозяина игры; в лёгком режиме, при экономии трафика и «меньше движения» роликов нет.

Сменил картинку острова или арены — ролик пересобрать (он собран поверх неё) и поднять `?v=` (`data-loop` в app.js —
острова, `stageLoop` в fx.js — арены); пока не пересобран — убрать остров из `LOOP_ISLANDS` / `LOOP_STAGES` в fx.js.
## Острова и арены 9–13 (26–27.11.2026)

Хозяин игры, когда острова и арены 9–13 были нарисованы заново: «и анимацию для островов сделай и переходы между островами
которых не хватает». Модель — Kling 4.0, за кредиты: безлимита у Kling на сайте нет (переключатель уводит на страницу его
покупки), безлимит есть только у Seedance 2.5, а её перелёт сакуры хозяин игры 15.11 счёл хуже; на вопрос он выбрал «Kling 4.0
за кредиты» (200–300 кредитов), потом ещё «Доснять, 62,5 кр.». 12,5 кредита за ролик 5 с 720p; снято 29 роликов (петли,
перелёты и пересъёмки после двух независимых проверок по кадрам) — 362,5 кредита. Заявки и стенд Claude —
`E:/uwu-trial/scenes/live913` (`prompts.py` — что ушло в генератор, `jobs.json`, `clips/`, сборка `build_stage.py`, `build4.py`).

- **Петля и то, что плывёт.** Kling не держит на месте то, что дрейфует, сколько ни пиши «stay in place / bob in its own
  place»: облака Инферно за ролик уезжали на 42–58 точек, знамёна трона к концу наклонялись, осколки Зазеркалья тонули на 40–45
  точек (на арене — уходили в углы на 60–90), дракон перед солнцем улетал на 78. Наплыв на стыке такое двоит (две полупрозрачные
  копии каждые 4–5 с). Помогает только `image-to-video` с картинкой первым и последним кадром (`start_image` = `end_image`, так
  снят и остров новичков): к концу всё возвращается на место, наплыв короткий (6 кадров). Так сняты острова Инферно, Драконьего
  пика, Зазеркалья и трона и арена Зазеркалья. Остров Атлантиды — первый дубль по образцу (`reference-to-video`), как 1–8.
- **Дорисованное.** Kling добавляет своё: облака на чистом небе арены Инферно (к концу закрывали луну и на стыке пропадали —
  переснято с «The night sky stays perfectly clear…»), расходящиеся круги посреди озера Зазеркалья (дважды, несмотря на запрет;
  вторая проверка сочла их уместными — «мягкая капля на зеркальном озере»), облака по бокам замка на арене Зазеркалья.
- **Доводка после третьей проверки** (она мерила рывки по отдельным областям кадра): дракон перед солнцем шёл «через три» —
  в целом кадре повторов не видно (искры и пар меняются каждый кадр), поэтому область дракона отдельно прогнана через SVFI
  с удалением повторов и вклеена обратно по мягкой маске (`regional_svfi.py` у Claude; было 58% почти стоящих шагов в его
  области, стало 1%); у трона Kling возвращал облачную гряду правого нижнего угла наплывом посреди ролика, у Зазеркалья рисовал
  ~12 капель-кругов на озере — эти места взяты из картинки ключом `motion-raw.py --keep маска.png` (облачное море трона и так
  стоит, озеро на картинке спокойное); тон первых кадров выровнен (Kling идёт от тона картинки к своему за ~5 кадров). Четвёртая
  проверка: знамёна трона тоже шли «через три» — каждое прогнано через SVFI по своей области, как дракон; ромбы вокруг трона
  Kling посреди ролика перерисовывал (мигали и двоились) — кольцо вокруг трона взято из картинки (ромбы стоят); стык в один
  кадр давал остановку на кадр и рывок (конец ролика Kling держит позу 3 кадра) — стык в 3 кадра: с картинкой первым и
  последним кадром смешиваются почти одинаковые позы, двоения нет. У Инферно — 6 кадров, у Атлантиды (по образцу) — 12.
- **Острова** собраны `tools/motion-raw.py` (весь ролик Kling на месте картинки, тон подогнан): `image-to-video` держит кадры
  «через два–три», поэтому `--even`. У трона синий канал ролика ниже картинки на ~21: подгонка тона в motion-raw пропускает
  канал, если сдвиг больше 24 (остров серел при проявлении ролика) — синий поднят заранее (`ffmpeg -vf "lutrgb=b='clip(val+20,0,255)'"`).
- **Арены** — на весь кадр, как переснятые арены Гароу, Сукуны, Дофламинго и Аки (арены 9–13 и стоят во весь кадр, блок
  ARENA27 в battle.css): `image-to-video`, первый кадр — арена 2:3 целиком в кадре 9:16 с чёрными полосами сверху и снизу
  (Kling держит их чёрными). Позы — «через три»: 74–80 почти стоящих шагов из 120 (`islands/kling/cadence.py` у Claude — по
  самой подвижной пятой части кадра; замер по всему кадру этого не видит). Сборка: `hq/even24.py` (повторы — промежуточные кадры
  по потоку) → SVFI ×8 **без удаления повторов** (`remove_dup_mode=0`: D3 после even24 снова выкидывал «почти стоящие» кадры
  медленных мест — у арены Зазеркалья вернулись рывки, ~8 в секунду) → 30 к/с → Topaz Gaia HQ до 1080×1920 → без полос,
  1024×1536 → `motion-raw.py` по всему кадру. Арена Зазеркалья — без SVFI вовсе, 24 к/с из выровненного: SVFI и без D3 давал
  ей почти стоящие кадры (мерцание осколков). Рывков после сборки — 0–0,65 в секунду (принятые арены — 0–0,9).
- Проверка в игре — стенд Claude `live_check.py`: петля острова на странице «Арена», ролик сцены в бою (лежит ровно на
  картинке, во весь кадр), перелёт в сцене «Новый остров» (`?scene=island-8` … `island-12`); в лёгком режиме и при «меньше
  движения» роликов нет.

Общая часть заявки — та же, что у арен боссов (`bossarena/kling.py`: штатив, свет не меняется, движение в каждом кадре без
«через два», петля); у арен ещё пустой пол в нижних двух третях и строка про чёрные полосы, у снятых с картинкой в начале и в
конце — строка про возвращение:

```
LETTERBOX: the solid black bars across the top and the bottom of the frame are part of the frame. They stay pure black, flat and empty in every frame; nothing moves into them and nothing is drawn on them.
The first frame and the last frame are both exactly this picture: every moving thing (clouds, banners, glass shards, the dragon) moves only a little around its own place and is back exactly where it is in the picture by the last frame.
```

### Острова 9–13

**Инферно** (`inferno`) — картинка первым и последним кадром

- The red spider lilies in both bottom corners tremble and sway gently but clearly in the hot air rising from the lava: their long thin petals and stems bend softly, each flower with its own rhythm; they visibly move the whole time.
- The two lava falls on the right pour down continuously and clearly; the glowing lava river flows steadily under the red arched bridge, its bright orange surface slowly churning with bubbles.
- The small blue ghost flames floating around the temple bob gently up and down and flicker; the blue fire inside the stone lantern flickers too.
- The red lanterns of the temple glow with a soft living flicker.
- Tiny orange embers float up slowly from the lava.

Стоит: The red moon, the dark clouds in the sky, the temple and its bone horns, the cliffs and rocks, the red bridge, the torii gate, the stone lanterns, the chain posts and the dead trees.

**Атлантида** (`atlantis`) — по образцу (`reference-to-video`)

- The long green kelp and seaweed sway gently but clearly in the slow underwater current, each strand with its own rhythm; they visibly move the whole time. The tentacles of the sea anemones in the corners wave softly.
- The shafts of sunlight from the water surface at the top shimmer and slowly sway; soft rippling light glides over the marble.
- Small bubbles rise slowly and steadily toward the surface at different depths.
- The blue crystal lamps glow with a soft pulsing light; the pearls in the open shells glint.
- The water surface at the very top ripples gently.

Стоит: The palace, its domes, columns and windows, the marble stairs and balustrade, the shells, the corals, the pedestals and the sun mosaic.

**Драконий пик** (`dragon`) — картинка первым и последним кадром

- The orange maple trees on both sides sway gently but clearly in the warm wind, each with its own rhythm, and shed a few red-orange leaves that drift slowly down; they visibly move the whole time.
- White steam rises slowly and continuously from the hot spring pool on the mountain and from the small cauldron at the bottom left.
- The colorful prayer flags flutter in the wind; the red paper lanterns sway slightly and glow with a soft flicker.
- The small dragon in front of the sun slowly beats its wings while staying in exactly the same spot; it does not fly anywhere.
- Tiny glowing embers drift slowly upward through the air; the lava at the bottom glows and flows slowly.
- The clouds drift very slowly.

Стоит: The mountain and rocks, the stone dragon statue, the pagoda, the shrine gates, the stairs, the bridges and the sun.

**Зазеркалье** (`mirror`) — картинка первым и последним кадром

- The lavender, roses and hydrangeas in both bottom corners sway gently and evenly in a soft steady breeze from the very first frame to the last, each with its own small rhythm; they never stop and never swing hard.
- The floating glass shards in the sky turn slowly and glint, each bobbing gently up and down in its own place and returning to where it started; they never travel across the sky.
- The lake stays mirror-calm: only the short horizontal ripple lines already drawn shimmer softly and the reflections waver very slightly. No ring ripples, no drops, nothing falls into the water.
- Soft light glimmers across the glass of the tall mirrors now and then.

Стоит: The palace and its island, the tall mirrors and their frames, the chess pieces, the checkerboard path, the street lamp with the clock, the small table, the two moons and the clouds in the sky.

**Звёздный трон** (`throne`) — картинка первым и последним кадром

- The sea of clouds below the palace drifts slowly and continuously, the soft clouds rolling gently the whole time.
- The stars twinkle softly and the milky way shimmers gently; now and then a small shooting star glides across the sky.
- The crystal lanterns along the stairs glow with a soft pulsing light; small sparkles glint on the crystal palace and on the glass dome.
- The white banners with the four-pointed stars hang straight down; only their lower tips ripple very slightly in the night air. They never swing sideways and never bend.

Стоит: The crystal palace, its spires and glass dome, the star throne, the crystal stairs and railing, the banner poles, the rocks and the crescent moon.

| Остров | Петля острова | Вес | Петля арены | Вес |
| --- | --- | --- | --- | --- |
| Инферно | 115 кадров, 24 к/с, 4,8 с | 362 КБ | 139 кадров, 30 к/с, 4,6 с | 974 КБ |
| Атлантида | 109 кадров, 24 к/с, 4,5 с | 660 КБ | 139 кадров, 30 к/с, 4,6 с | 1827 КБ |
| Драконий пик | 118 кадров, 24 к/с, 4,9 с | 440 КБ | 139 кадров, 30 к/с, 4,6 с | 1857 КБ |
| Зазеркалье | 118 кадров, 24 к/с, 4,9 с | 365 КБ | 118 кадров, 24 к/с, 4,9 с | 1685 КБ |
| Звёздный трон | 118 кадров, 24 к/с, 4,9 с | 407 КБ | 139 кадров, 30 к/с, 4,6 с | 1450 КБ |

Адреса — те же, что у островов 1–8: `data-loop` с `?v=5` (app.js), `stageLoop` с `?v=2` (fx.js): этих файлов у игроков ещё не было.

### Арены 9–13

**Инферно** (`inferno`)

- The red spider lilies at the left and right edges sway gently but clearly in the hot wind, each flower with its own rhythm; they visibly move the whole time.
- The two lava falls at the left and right edges pour down continuously; the glowing lava at their foot churns slowly.
- The blue ghost flames in the two stone lanterns flicker and dance the whole time.
- The red lanterns of the temple glow with a soft flicker.
- Tiny orange embers float up slowly near the left and right edges.

Стоит: The blood-red moon, the temple and its bone horns, the cliffs, the stone lanterns, the chains and posts and the two big bone horns in the bottom corners.

**Атлантида** (`atlantis`)

- The kelp and seaweed at the left and right edges sway gently but clearly in the slow underwater current, each strand with its own rhythm; they visibly move the whole time. The sea anemones wave their tentacles softly.
- The shafts of sunlight from the surface at the top shimmer and sway slowly; the water surface at the very top ripples.
- Small bubbles rise slowly along the left and right edges and from the two pearl shells at the bottom.
- The blue crystal lamps on the columns glow with a soft pulsing light; the pearls in the shells glint.

Стоит: The palace and its domes, the two marble columns and their crystal lamps, the shells, the corals and the sun mosaic.

**Драконий пик** (`dragon`)

- The orange maple trees at the left and right edges and in the bottom corners sway gently but clearly in the warm wind, each with its own rhythm, and shed a few leaves that drift down along the edges; they visibly move the whole time.
- Thin white smoke rises slowly and continuously from the two incense burners.
- The colorful prayer flags flutter in the wind; the red paper lanterns sway slightly and glow with a soft flicker.
- The small dragon in front of the sun hovers in the same spot and slowly beats its wings.
- The clouds drift slowly; a few tiny embers float up near the volcano.

Стоит: The volcano, the pagoda, the stone dragon statue, the lantern posts, the incense burners and the sun.

**Зазеркалье** (`mirror`)

- The white roses, lavender and hydrangeas in the bottom corners sway gently and evenly in a soft steady breeze from the very first frame to the last, each with its own small rhythm; they never stop and never swing hard.
- The floating glass shards in the sky turn slowly and glint, each bobbing gently up and down in its own place and returning to where it started; they never travel across the sky.
- The water around the distant castle shimmers softly; its reflection wavers very slightly.
- Soft light glimmers across the glass of the tall mirrors now and then.

Стоит: The castle and its island, the tall mirrors and their frames, the chess pieces and the moons.

**Звёздный трон** (`throne`)

- The soft white clouds in the bottom corners and along the edges roll and drift slowly the whole time.
- The stars twinkle softly and the milky way shimmers gently; now and then a small shooting star glides across the sky.
- The white banners with the four-pointed stars wave softly in the night wind.
- The hanging crystal lanterns sway very slightly and glow with a soft pulsing light; small sparkles glint on the crystals and on the glass dome.

Стоит: The glass dome, the star throne, the spires, the banner poles, the crystal clusters and the crescent moon.

## Бездна (04.12.2026)

Две арены Бездны и две шапки её листа — тем же способом, что арены 9–13 (картинка первым и последним кадром, кадр 9:16 с
полосами), сборка — `tools/motion-raw.py`. Заявки, что забраковано и номера — `tools/prompts/abyss-art.md`, «Живые арены и шапки».

## Арена рейда — Kling 4.5 (15.12.2026)

Новогодний ивент, арена рейда `raid` — тем же способом, что арены 9–13 и Бездны (картинка первым и последним кадром, кадр 9:16
с полосами, `motion-raw.py --even --fade 6`), но на Kling 4.5 Preview (`kling_4_5_preview`; хозяин игры: «анимируй эту арену в
килинг 4.5 как все наши арены»). Отличия от 4.0: 5 с 1080p — 12,5 кредита (черновик 480p — 5), безлимита нет; кадр на выходе —
1072×1888, по высоте сплющен (полосы по 147 вместо 150) — кусок резать по найденным краям полос, а не по 150; кадры держит так же
«через три» — без `--even` не ставить. Заявка, номера и сборка — `tools/prompts/newyear-2026.md`, «Арена рейда».
