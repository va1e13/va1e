# Набор верса: обложка баннера с петлёй, пакет, фоны верса, Лавка UWU (15.11.2026)

Хозяин игры: «Набор для нового верса: обложка баннера с петлёй, пакет, лавка UWU, фон верса — давай всё это в Nano Banana
Pro сделаем с браузера на анлимитед в той же стилистике, что и острова»; для каких версов — «для всех». По ходу работы:

- «не копируй именно те, что были, картинки, а сделай в новом формате с той же рисовкой, что острова, но промт сделай сам
  подходящий» — прежние картинки генератору не показывались (кроме витрины лавки — как схема мест); образцы стиля —
  новые острова, сцены придуманы заново;
- «поменяй в Ван-Писе корабль на Гоинг Мерри» и, про первый пакет Блича, «как эта картинка к Бличу относится? добавляй
  отсылки» — в каждой картинке теперь узнаваемые вещи своего аниме (раздел «Отсылки»);
- «фон для карт подгони тоже, чтоб его фулл было видно, а не одну луну, как ща», потом, посмотрев вертикальный фон под
  картой: «верс собран окей, но для фона под карточку надо свой формат и другая картинка» — у верса две картинки:
  фон сцены «верс собран» (2:3) и свой фон под карточку тянки (4:5).

Что входит в набор верса:

| Что | Файл | Размер в игре | Формат |
| --- | --- | --- | --- |
| обложка баннера | `public/banners/<верс>.webp` (+ `sm/`) | 1280×720 | мир верса; главное — в правых двух третях, слева спокойно: там заголовок баннера |
| ролик-петля обложки | `public/banners/<верс>.mp4` | 1280×720 | Kling 4.0 по обложке; движется только живое |
| пакет | `public/visuals/packs/<верс>.webp` | 660×1020, прозрачный фон | фольгированный пакет с арочным окном-картинкой, золотой медальон с цветком сакуры, обжим сверху и снизу |
| фон под карточку | `public/verses/card/<верс>.webp` | 800×1000 (4:5) | видимая часть окна карточки; середина спокойная — её закрывает карта, узнаваемое — в боковых полях и верхних углах |
| фон «верс собран» | `public/verses/<верс>.webp` | 720×1080 (2:3; было 840×560) | другое место того же мира во весь экран сцены |
| Лавка UWU | `public/visuals/shop-lavka.webp` | 1024×1536 | одна на игру: новая витрина; вывеска и шесть мест под товары — там же, где были |

Сделано для девяти версов и стандартного набора (у него — обложка, ролик и пакет); фоны есть ещё у «Особых» (`special`),
с 16.11.2026 у них и обложка — для шапки верса в коллекции (ниже, «Обложка „Особых“»).
Убранный верс `sxf` не перерисовывался.

## Как нарисовано

- Nano Banana Pro на сайте higgsfield.ai, в браузере хозяина игры, с включённым Unlimited (из Claude Code через MCP
  безлимит не даётся), 2K. Обложки — 16:9 (2752×1536), пакеты и фоны «верс собран» — 2:3 (1696×2528), фоны под карточку —
  4:5 (1856×2304). Исходники по 6–10 МБ в репозиторий не кладём.
- Образцы стиля — две картинки новых островов (`public/islands/`): ночные сцены — сакура и новички, сумерки — сакура
  и пляж, день и закат — пляж и новички. В заявке сказано, что это образцы рисовки, а не содержания.
- Правка готовой картинки («замени корабль», «добавь отсылки», «убери колесо»): сама картинка идёт единственным
  образцом, заявка начинается с «Edit the reference image. Keep the whole picture exactly as it is … and change only
  this: …». Остальное генератор сохраняет почти точно — так правились обложки (их композиция под заголовок баннера уже
  была выверена) и два пакета.
- Unlimited рисует по одной картинке за раз, 3–6 минут на картинку. Очередь вёл скрипт на странице сайта: образцы
  выбираются из загруженных, заявка вставляется, перед запуском проверяется, что Unlimited включён, стоит 2K и нужные
  пропорции. Пропорции скриптом не переключаются (меню открывается только настоящим нажатием) — картинки шли пачками
  по пропорциям.
- Все заявки — ниже; у Claude они лежат в `E:\uwu-trial\verse-kit\kit.py`.

Общий хвост заявок (стиль и запреты) — для картинок без отсылок:

> The reference images are style references only: copy their drawing style and level of detail, do not copy their
> objects. Art style: clean modern colored manga background illustration, crisp even black ink outlines, flat cel colors
> with simple two-tone shading, fine halftone screentone dots, vivid natural colors. Richly detailed but clean and
> readable, no heavy cross-hatching, no noise. No people, no characters, no animals, no text, no letters, no logos, no
> UI, no border, no frame.

Для картинок с отсылками последняя фраза мягче — «No people, no text, no letters, no UI, no border, no frame»: существа
и знаки, названные в заявке, разрешены. Людей в картинках нет нигде.

## Отсылки

Первый проход был «безымянным»: белая башня с полумесяцем для Блича, храм в горах для «Магической битвы», пиратский
корабль без флага для Ван-Писа. Хозяин игры: «как эта картинка к Бличу относится? добавляй отсылки». Теперь в заявке
названо аниме и перечислены его вещи — предметы, знаки, места; генератор их знает по именам, но главное описано
словами, чтобы не перепутал:

| Верс | Что узнаётся |
| --- | --- |
| Ван-Пис | Гоинг Мерри (носовая фигура — голова барана, парус и флаг с черепом в соломенной шляпе, мандариновые деревья на корме), соломенная шляпа, сундук |
| Наруто | Скала Хокаге, резиденция Хокаге, знак Скрытого Листа на протекторах и полотнищах, кунаи и сюрикены, раменная |
| Блич | Зангецу (чёрный меч-тесак с обмотанной рукоятью), маска пустого, адские бабочки, Сейрейтей, стойка Сокёку, чёрные дуги Гецуги |
| Магическая битва | палец Сукуны в ящике, бумажные печати и симэнава на ториях техникума, синее проклятое пламя, чёрная вспышка, молоток, гвозди и соломенная кукла Нобары, куб Тюремных врат |
| Клинок | глициния, клинок ничирин, разрубленный валун, лисья маска Урокодаки, чёрно-зелёная клетка хаори, серьги-ханафуда, ящик Нэдзуко, ворон |
| Атака титанов | Стена и город под ней, Колоссальный титан над стеной, Крылья свободы, клинки и УПМ, ключ от подвала, плащ разведкорпуса |
| Человек-бензопила | Почита, бензопила со шнуром стартера, телефонная будка с ромашками, чёрный галстук, цепи с зубьями |
| Ванпанчмен | жёлтый костюм, белый плащ и красные перчатки на бельевой верёвке, кратер от удара, башня Ассоциации героев, велосипед со шлемом, кактус |
| Хвост Феи | здание гильдии и её знак на полотнищах, Хэппи, ключи звёздных духов, доска заданий, магический круг, белый чешуйчатый шарф |

Чего в заявках с отсылками избегать (каждое — случай из этой работы):

- **Спирали и колёса.** «Round swirl-spiral school button emblems» на пакете «Магической битвы» вышли знаком Конохи, а
  «a huge golden eight-handled wheel» (колесо Махораги) — корабельным штурвалом («какого … тут штурвал и знаки скрытого
  листа»). Убраны правкой; спираль теперь только у Наруто и названа полным именем.
- **«Фигура на носу».** «The white sheep figurehead … seen from behind» на палубе Гоинг Мерри дало живого барана на
  палубе. Нужно: «a carved white wooden sheep head on a curved neck, a part of the ship, not a live animal».
- **Пустая середина у корабля.** Заявка «середина — спокойное небо» убрала с палубы мачту: парус и марс повисли в
  воздухе («фулл иишно получилось, палуба в воздухе, переделывай»). Вещь, у которой есть опора, должна стоять в
  кадре целиком: мачта описана от палубы до верха, а образцом корабля третьей картинкой дана обложка.

- **Верхние углы фона под карточку заняты.** Слева там имя тянки, справа крестик: флаг Ван-Писа в правом верхнем углу наполовину закрыт крестиком. Узнаваемое лучше держать в боковых полях ниже десятой части высоты.
- **Хэппи без крыльев.** На фоне под карточку «Хвоста Феи» кот сидит на бочке без крыльев, хотя в заявке «with white wings», — оставлено: крылья у него появляются в полёте (на обложке он летит и с крыльями).

Что ещё генератор сделал не так:

- **Левая треть отдельным кадром.** У двух обложек из десяти (Клинок, Хвост Феи) слова «the left third is …» дали
  страницу манги: слева отдельная картинка за чёрной линией. Обе перерисованы; левая часть теперь описана как
  продолжение той же сцены («on the left the same quay and canal run on, in the same continuous landscape…») и добавлена
  фраза «The whole picture is one single continuous scene: no comic panels, no dividing lines, no split layout, no
  inset frames». Она стоит во всех заявках обложек и фонов.
- **Палуба в воздухе.** Самый первый фон Ван-Писа: «the ship wheel on the raised quarterdeck in the upper part» —
  мостик повис в небе между мачтами. Добавлено «Everything is physically connected: no floating platforms, nothing
  hanging in the air».

## Обложки баннеров, 16:9

Заявка первого прохода: «Wide 16:9 key art for a mobile card game banner:» + сцена + хвост:

> The whole picture is one single continuous scene: no comic panels, no dividing lines, no split layout, no inset
> frames. Composition: the main landmark fills the right two thirds of the picture; the left third is calmer and more
> open, so a title can be placed over it; nothing important at the very bottom edge.

Потом на семь обложек правкой добавлены отсылки (образец — сама обложка); у Наруто и «Атаки титанов» место узнаётся
само, у стандартного набора отсылок нет. Правка: «Edit the reference image. Keep the whole picture exactly as it is - the same composition, drawing style, ink outlines, colors, lighting and every object - and change only this: …» + что изменить + «The new parts are drawn in exactly the same style…».

| Набор | Сцена (первый проход) | Правка: отсылки |
| --- | --- | --- |
| Ван-Пис | a big wooden pirate ship with cream sails, rope rigging and warm glowing lanterns anchored in a turquoise tropical bay at sunset; behind it a lush jungle island with tall rocky spires and palm trees; a small wooden pier, barrels and an open treasure chest full of gold coins on the sandy shore in the lower right corner; the left third is open sea with the low orange sun, a glittering path of light on gentle waves and a few distant islands; big pink and orange clouds; the ship flies a plain dark flag. | the pirate ship becomes the Going Merry, the ship of the Straw Hat Pirates from One Piece: a small rounded caravel with a white sheep figurehead with curled horns at the bow, white railings, one main mast with a big square white sail painted with a black skull and crossbones wearing a straw hat, a small lateen sail at the stern, a black pirate flag with the same straw hat skull at the top of the mast and tangerine trees on the rear deck, anchored at the same place and about the same size as the old ship; and a straw hat with a red band lies on top of the barrel on the pier. |
| Наруто | a hidden ninja village in a forested valley at golden hour: a dense town of colorful wooden houses with round and pagoda style roofs, a large round red tower with a pointed roof standing in the middle, water tanks and power lines, and above the town a great tan cliff with a row of giant stone faces carved into the rock; tall trees with green and autumn red leaves frame the right edge; the left third is the forest valley and blue misty hills fading into a warm peach sky. | — |
| Блич | a vast white-walled spirit city on a moonlit night: endless white plaster walls and halls with grey tiled roofs climbing a hill, tall slender white towers, and on top of the hill a huge white tower complex on a rocky cliff; a wide paved avenue leading to a big wooden gate; blossoming cherry trees along the walls with petals drifting in the wind; the left third is deep blue night sky with a bright crescent moon, stars and thin clouds. | add references to Bleach: black swallowtail butterflies (hell butterflies) fluttering in the night air over the avenue and near the cherry trees; on the hilltop beside the big white tower a tall wooden execution stand with a giant halberd (the Sokyoku); in the lower right foreground a huge black cleaver-shaped sword with a white cloth-wrapped hilt (Zangetsu) planted upright in the pavement with a white horned hollow mask with red stripes leaning against it. |
| Магическая битва | a secluded sorcery school in forested mountains at dusk: a complex of traditional Japanese temple halls with dark tiled roofs and wooden verandas, a five-story pagoda, long stone stairways passing under red torii gates, stone lanterns glowing warm, tall cedar trees and thin mist between the roofs; the left third is layered forested mountain ridges under a purple and orange dusk sky with the first stars. | add references to Jujutsu Kaisen: paper talisman seals with red brush marks pasted on the torii gates and on the pillars of the halls, sacred ropes with zigzag paper streamers across the gates; pale blue wisps of cursed flame floating between the roofs; in the lower right foreground on a stone ledge an open wooden box holding a mummified dark red finger with a black nail wrapped in seal paper, and beside it a small dark cube covered with closed eyes. |
| Клинок | a traditional Japanese estate on a wooded mountain at night, surrounded by blooming wisteria: a wooden gate and a mansion with tiled roofs and warm glowing paper windows, long clusters of lilac wisteria hanging from old trees, a stone path with glowing lanterns, a small arched wooden bridge over a stream; on the left the garden opens, in the same continuous landscape, to a wide view of misty mountain ridges under a huge full moon with drifting petals. | add references to Demon Slayer: on the stone path in the lower middle a wooden box with shoulder straps with a katana with a round black guard leaning on it and a green-and-black checkered haori draped over it; a white fox mask with red markings hanging on the lantern post by the bridge; a black crow perched on the bridge railing; several glowing butterflies near the wisteria. |
| Атака титанов | a medieval walled city at golden hour: a gigantic stone wall, many times taller than the houses, curving away into the far distance; inside it a dense town of half-timbered houses with red tiled roofs, a river with a stone bridge and a tall cathedral bell tower; outside the wall green fields and forests; the left third is the wall receding into the hazy distance under a wide sky with big sunlit clouds. | — |
| Человек-бензопила | a city street in Japan at dusk just after rain: small shops with striped awnings and glowing blank signs, a vending machine, a public telephone booth, tangled utility poles and wires overhead, apartment blocks with lit windows, a pedestrian crossing on wet asphalt full of reflections; a dramatic red and orange sunset sky; the left third is the street running into the distance toward the low red sun between the buildings. | add references to Chainsaw Man: a small round orange dog-like creature with a chainsaw blade on its forehead and a pull-cord handle on its back (Pochita) sleeping on the bench under the striped awning; a bunch of white daisies inside the telephone booth; a chainsaw with a starter cord leaning against the vending machine; a black necktie hanging on the back of the bench. |
| Ванпанчмен | a gigantic modern metropolis at sunset seen from above the rooftops: a dense skyline of towers, elevated highways and rail lines, and in the middle distance on the right a colossal fortress-like headquarters tower rising far above the city; a rooftop with a water tank, antennas and pipes in the lower right foreground; the left third is the city fading into golden haze under the big low sun and long streaked clouds. | add references to One-Punch Man: on the rooftop in the lower right foreground a clothesline with a yellow hero jumpsuit, a white cape and a pair of red rubber gloves hung out to dry, red boots standing below, and a bicycle with a green helmet and goggles leaning against the water tank; in the middle of the city a huge round crater with broken buildings around it. |
| Хвост Феи | a fairy-tale port town at sunset: at the end of a cobbled quay stands a big guild hall, a castle-like building of stone and timber with red roofs, a central tower and long plain red banners; half-timbered houses with flower boxes, a canal with a stone bridge and small boats, a cathedral with tall spires on a hill; on the left the same quay and canal run on, in the same continuous landscape, into an open harbor and the sea with the low golden sun and sailing boats in the distance. | add references to Fairy Tail: the long red banners on the guild hall and the flags on its towers bear the white Fairy Tail guild emblem - a stylized fairy with a tail; a large round sign with the same emblem above the entrance; a small blue cat with white wings (Happy) hovering over the canal with a fish in its paws; a faint glowing magic circle in the sky above the guild hall. |
| стандартный | a grand five-story pagoda temple on a hill among blooming cherry trees at twilight: red wooden halls with curved tiled roofs, stone stairs with glowing paper lanterns, pink petals drifting in the wind, a sea of clouds and distant mountain peaks below; the left third is the violet and pink twilight sky with a huge pale full moon rising. | — |

### Обложка «Особых» (16.11.2026)

Хозяин игры, глядя на пустую шапку верса «Особые» в коллекции: «и сюда картинку сгень». Баннера у «Особых» нет — обложка
нужна только шапке (`verseHead` в app.js, без ролика), `public/banners/special.webp` + `sm/`. Образцы — сами фоны
«Особых» (`verses/special.webp` и `verses/card/special.webp`, как PNG): в заявке сказано, что это то же место —
розовый хрустальный дворец с бордовыми шторами, золотыми кольцами со звёздами и тёмными розами, — и нарисовать его
новым широким видом. Отсылки — к Основательнице (единственная особая карта): тиара со звездой на шёлковой подушке и её
фиолетовый цветок с золотыми кистями на круглой сцене, слева в стрельчатом окне бледно-розовая луна с золотой
звёздочкой, как на её арте. Нарисовано два варианта, хозяин игры оставил первый, не глядя второй: «не надо второй
вариант оставь первый». Заявка — `SPECIAL_COVER` в `E:\uwu-trial\verse-kit\kit.py`; из исходника — `python
tools/verse-art.py cover special <исходник>`, потом `tools/thumbs.py`.

Гоинг Мерри в заявках описан одной и той же фразой:

> the Going Merry, the ship of the Straw Hat Pirates from One Piece: a small rounded caravel with a white sheep
> figurehead with curled horns at the bow, white railings, one main mast with a big square white sail painted with a
> black skull and crossbones wearing a straw hat, a small lateen sail at the stern, a black pirate flag with the same
> straw hat skull at the top of the mast and tangerine trees on the rear deck

## Ролики-петли обложек

Kling 4.0, режим `reference-to-video`, 720p, 5 с, 16:9, 11,25 кредита за ролик. Снято 19 роликов (213,75 кредита): десять — по обложкам первого прохода, девять — после добавления отсылок (семь обложек изменились; у Ван-Писа и «Бензопилы» понадобился второй дубль). В игре десять.

Образцом идёт сама генерация обложки на Higgsfield (её `job_id` годится в `image_references`: заливать картинку заново
не нужно). Общая часть заявки — как у островов (`tools/prompts/kling-loops.md`), своё у каждой обложки — что движется
и что стоит. Сборка — тот же `tools/motion-live.py`: картинка стоит, из ролика берётся только настоящее движение.
Сменил обложку — убери верс из `LOOP_BANNERS` (fx.js), пока ролик не пересобран.

| Набор | Петля | Живого в кадре | Вес | Что сделала сборка |
| --- | --- | --- | --- | --- |
| Ван-Пис | 104 кадров, 4,37 с | 43% | 693 КБ | — |
| Наруто | 63 кадров, 2,62 с | 22% | 461 КБ | стоячие начало и конец отрезаны (кадры 41–119 из 121); ролик шёл рывками (22 шагов из 78 почти стояли) — кадры достроены по движению; камера ходила до 1,47 точки — кадры поставлены на место |
| Блич | 105 кадров, 4,38 с | 10% | 368 КБ | ролик шёл рывками (13 шагов из 120 почти стояли) — кадры достроены по движению |
| Магическая битва | 64 кадров, 2,67 с | 34% | 465 КБ | стоячие начало и конец отрезаны (кадры 33–112 из 121); ролик шёл рывками (40 шагов из 79 почти стояли) — кадры достроены по движению |
| Клинок | 104 кадров, 4,33 с | 12% | 469 КБ | — |
| Атака титанов | 64 кадров, 2,67 с | 19% | 333 КБ | стоячие начало и конец отрезаны (кадры 31–110 из 121); камера ходила до 0,39 точки — кадры поставлены на место |
| Человек-бензопила | 100 кадров, 4,20 с | 7% | 218 КБ | — |
| Ванпанчмен | 105 кадров, 4,38 с | 23% | 440 КБ | ролик шёл рывками (60 шагов из 120 почти стояли) — кадры достроены по движению |
| Хвост Феи | 105 кадров, 4,38 с | 8% | 397 КБ | камера ходила до 1,04 точки — кадры поставлены на место |
| Геншин Импакт (30.11.2026) | 62 кадра, 2,61 с | 12% | 292 КБ | стоячее начало отрезано (кадры 33–119 из 121); ролик шёл рывками (43 шага из 86 почти стояли) — кадры достроены по движению. Второй дубль: в первом (184bca99) вместо «семян одуванчика» по небу летели целые одуванчики со стеблями, а слаймы вытягивались в полтора раза |
| стандартный | 105 кадров, 4,38 с | 6% | 420 КБ | камера ходила до 0,44 точки — кадры поставлены на место |

- **Закат «идёт».** В первом дубле обложки Ван-Писа с Гоинг Мерри небо за пять секунд потемнело, а солнце село — сборка отбросила вторую половину ролика, петля вышла 1,9 с. В заявку добавлена строка «The sun does not move: it stays at exactly the same height above the horizon for the whole clip, and the sky keeps exactly the same colors» и «the sun disc» в список неподвижного — второй дубль ровный (4,4 с). То же у первого дубля «Бензопилы» с отсылками (свет поплыл с четвёртой секунды, плюс рывки) — переснят с той же строкой.
- **Рывки «через кадр».** У роликов «Магической битвы» и «Ванпанчмена» половина шагов между кадрами почти нулевая (12 кадров в секунду вместо 24). Сборка достраивает промежуточные кадры по движению; после неё ход ровный (проверка `cadence.py` на стенде), на кронах и пламени следов не видно — дубли оставлены.
- **Существо на обложке** (Почита спит, Хэппи висит над каналом) оживает, если написать, что оно делает на месте: «breathes: its body rises and falls slowly and gently», «hovers in place… it stays at the same spot». В список неподвижного его не вносить.

Что движется и что стоит (строки `ANIMATION DETAILS` и `STILL ELEMENTS` заявки):

**Ван-Пис**

- The palm fronds and jungle foliage on the right sway gently but clearly in the sea breeze, each with its own rhythm; they visibly move the whole time.
- The sea moves with small soft waves; the sun reflection glitters and ripples on the water; gentle waves lap at the sandy shore and around the pier posts.
- The ship rocks very slightly at anchor; its big sail and the two black flags flutter softly in the wind; the emblem painted on the sail keeps its shape.
- The gold coins in the chest glint now and then.
- Clouds drift very slowly.
- The sun does not move: it stays at exactly the same height above the horizon for the whole clip, and the sky keeps exactly the same colors.
- стоит: The sun disc, the ship hull, its sheep figurehead, railings and mast, the pier, barrels, the straw hat, the treasure chest, the rocks and the island cliffs

**Наруто**

- The tree crowns along the right edge - green leaves and red autumn leaves - sway gently but clearly in the wind, each branch with its own rhythm; they visibly move the whole time; a few leaves drift down.
- The small trees between the houses stir gently.
- Thin mist drifts very slowly through the forest valley on the left.
- The power lines sway almost imperceptibly.
- стоит: All buildings, roofs, the red tower, water tanks, poles, the great cliff and the stone faces carved in it

**Блич**

- The blossoming cherry trees sway gently but clearly in the night wind, each with its own rhythm; they visibly move the whole time and shed pink petals.
- Pink petals drift slowly through the air across the picture at different depths.
- The black and purple butterflies flutter their wings and hover gently, drifting only a little.
- The two lanterns at the gate glow with a soft warm flicker.
- Stars twinkle softly; thin clouds drift very slowly across the night sky.
- стоит: The white walls, towers, roofs, the gate, the paved avenue, the rocky hill, the wooden stand with the halberd, the big black sword, the white mask and the crescent moon

**Магическая битва**

- The branches of the tall cedar and fir trees sway gently but clearly in the evening breeze, each tree with its own rhythm; they visibly move the whole time.
- The pale blue flames between the roofs flicker and waver softly in place.
- The zigzag paper streamers on the sacred ropes and the paper seal strips stir slightly in the breeze.
- Thin mist drifts slowly between the temple roofs and through the forest on the right.
- All stone lanterns glow with a soft warm living flicker; the paper windows of the halls glow softly.
- Stars twinkle softly; the dusk clouds drift very slowly.
- стоит: All temple halls, roofs, the pagoda, torii gates, stone walls, stairs, fences, the bodies of the stone lanterns, the wooden box with the finger and the dark cube with eyes

**Клинок**

- The hanging clusters of lilac wisteria sway gently but clearly in the night breeze, each cluster with its own rhythm; they visibly move the whole time and shed lilac petals.
- Lilac petals drift slowly through the air across the picture at different depths.
- The glowing blue butterflies flutter their wings and hover gently, drifting only a little.
- Mist drifts very slowly between the mountain ridges on the left.
- The stream flows gently under the bridge with small ripples; the reflections of the lanterns shimmer on the water.
- All lanterns glow with a soft warm living flicker; the paper windows of the house glow softly.
- Thin clouds drift very slowly across the night sky.
- стоит: The house and its roofs, the gate, the wooden bridge, the stone path, the rocks, the tree trunks and thick branches, the mountain ridges, the bodies of the lanterns, the wooden box with the checkered cloth, the sword, the white fox mask, the crow and the full moon

**Атака титанов**

- The tree crowns in the town, along the river and in the forest on the left sway gently but clearly in the breeze, each with its own rhythm; they visibly move the whole time.
- The river flows steadily under the stone bridge with small ripples and glints of light.
- The big clouds drift very slowly across the sky.
- The grass of the fields on the left ripples softly in the wind.
- стоит: The great stone wall and its towers, all houses and roofs, the stone bridge, the cathedral and its bell tower

**Человек-бензопила**

- The reflections of the lights and of the red sky in the puddles and on the wet asphalt shimmer and ripple softly the whole time.
- The blank shop signs, the vending machine and the lit windows glow with a soft living flicker.
- The striped awnings ripple slightly in the evening breeze; the leaves of the trees stir gently.
- The small orange creature sleeping on the bench breathes: its body rises and falls slowly and gently.
- The power lines sway almost imperceptibly.
- The red clouds drift very slowly.
- The sun does not move: it stays at exactly the same height for the whole clip, and the sky keeps exactly the same colors.
- стоит: The sun disc, all buildings, the utility poles and transformers, the telephone booth with the flowers, the body of the vending machine, the chainsaw leaning on it, the bench, the walls and the road markings

**Ванпанчмен**

- The long streaked clouds drift slowly and clearly across the sky the whole time.
- The yellow jumpsuit, the white cape and the red gloves hanging on the clothesline sway gently but clearly in the wind; the cape flutters softly.
- Golden haze drifts slowly over the distant city on the left; the low sun glows with a soft shimmer.
- Windows of the towers twinkle softly here and there; the small lights on the antenna mast blink slowly.
- Tiny cars glide slowly along the elevated highways.
- Thin dust drifts slowly over the big crater.
- стоит: All buildings, the colossal tower, the crater and the ruins around it, the highways and rail lines, the rooftop, the water tank, pipes, the bicycle, the boots and the antenna mast

**Хвост Феи**

- The long red banners on the guild hall and the small pennant flags on the towers flutter gently but clearly in the sea breeze, each with its own rhythm; they visibly move the whole time; the white emblems on them keep their shape.
- The small blue cat hovers in place above the canal: its white wings flap gently and its tail sways; it stays at the same spot.
- The big magic circle in the sky glows with a soft slow pulse.
- The water of the canal flows gently with small ripples and glints of sunset light; the moored boats bob very slightly.
- The sea glitters under the low sun; the sailing ships on the horizon rock almost imperceptibly.
- The clouds drift very slowly.
- The sun does not move: it stays at exactly the same height for the whole clip, and the sky keeps exactly the same colors.
- стоит: The sun disc, the guild hall and its towers, the clock, the round sign above the door, all houses and roofs, the stone bridges, the quay, the cathedral and the hill

**Геншин Импакт** (30.11.2026, хозяин игры: «и давай анимируем баннер в киллинг»; образец — генерация обложки на сайте, job id)

- The grass, the dandelions and the bushes in the foreground sway gently but clearly in the evening breeze, each with its own rhythm; they visibly move the whole time; nothing detaches from them.
- The glowing blue diamond crystal above the stone obelisk floats in place: it bobs gently up and down and turns slowly around its vertical axis; the ring of blue light on the ground around the obelisk pulses softly.
- The big teal-green orb in the hands of the stone statue glows with a soft slow pulse of light.
- The two small round jelly creatures on the grass at the lower right bounce very gently in place: their soft bodies squash and stretch only slightly and keep their round shape; they stay at the same spot.
- The four-pointed star crystals in the air twinkle softly and drift up and down a little in place.
- The sails of the windmills in the city turn slowly and steadily.
- The lake ripples softly with glints of warm sunset light.
- The clouds drift very slowly; the golden halo above the small floating island in the sky glows with a soft slow pulse.
- The light does not change: the sky keeps exactly the same warm peach and gold colors for the whole clip.
- Nothing flies or falls through the air: no seeds, no petals, no leaves, no particles.
- стоит: The stone statue with its wings and plinth, the stone obelisk, the cliff, the city walls, towers, cathedral and houses, the long stone bridge, the hills and the floating island with its white ruins

**стандартный**

- The blossoming cherry trees sway gently but clearly in the evening wind, each tree with its own rhythm; they visibly move the whole time and shed pink petals.
- Pink petals drift slowly through the air across the picture at different depths.
- The sea of clouds below rolls and drifts very slowly.
- All hanging paper lanterns and stone lanterns glow with a soft warm living flicker.
- стоит: The pagoda, the temple halls, all roofs, the red torii gate, the stone stairs, the rocks, the mountain peaks, the bodies of the stone lanterns and the full moon

## Фон под карточку тянки, 4:5

Стоит под карточкой (`.verse-bg` в окне `.sheet.card-sheet`; стили — конец `public/skin.css`, «карточка тянки: свой фон
под карту»). Видимая часть окна — от его верха до плиток характеристик — почти ровно 4:5, поэтому картинка такая же и
стоит во всю ширину без обрезки. Карта закрывает середину (22–78% ширины, 10–77% высоты), сверху слева — имя, справа —
крестик; низ уходит в затемнение под плитками. Значит: середина — спокойное небо или даль, всё узнаваемое — в боковых
полях и верхних углах, внизу тихая земля.

Заявка: «Vertical 4:5 backdrop illustration for a character screen of a mobile card game:» + сцена + хвост + общий стиль:

> The whole picture is one single continuous scene: no comic panels, no dividing lines, no split layout, no inset
> frames. Composition: a character card will stand in the middle of the screen and cover the central part of the
> picture, so the middle is only calm open space with nothing important; everything recognizable sits in the left and
> right margins and in the top corners. Large calm color fields, soft atmospheric depth, few small details.

У Ван-Писа третьим образцом идёт обложка с Гоинг Мерри («The THIRD reference image shows the ship: keep its design»).

| Верс | Сцена | Вес |
| --- | --- | --- |
| Ван-Пис | the world of One Piece on a bright morning. A turquoise sea with a low horizon and a blue sky with tall white clouds fill the middle of the picture. From the right edge the bow of the Going Merry enters the picture - the white sheep-head figurehead with curled horns on its curved neck, the white bow railing and the edge of the big sail, cut off by the frame; it is the same ship as in the THIRD reference image. In the top right corner above it flutters the black pirate flag with a skull in a straw hat. Along the left edge stands a leaning palm tree whose fronds reach into the top left corner; at its foot on pale sand, about three quarters down the picture, a small open treasure chest with gold coins and a straw hat with a red band. The bottom of the picture is quiet shallow water and sand. | 113 КБ |
| Наруто | the Hidden Leaf Village from Naruto on a sunny afternoon. A wide blue sky with soft clouds fills the middle of the picture, and far in the haze below it stands the pale cliff of the Hokage Rock with its carved stone faces, small and soft. Along the left edge the wooden corner of a ramen stand with a red curtain and a red paper lantern, and a wooden training post with kunai knives stuck in it; along the right edge a tall wooden pole with a long cloth banner bearing the Hidden Leaf swirl-leaf symbol and a tree with red autumn leaves reaching into the top right corner; a round water tank on a roof at the right. The bottom of the picture is a quiet sunlit street. | 125 КБ |
| Блич | the Seireitei from Bleach on a moonlit night. A deep blue night sky with a crescent moon, thin clouds and drifting cherry petals fills the middle of the picture, and far below it the white towers of the Seireitei stand small and pale. Along the left edge a tall white plaster wall with a grey tiled top and a blossoming cherry branch reaching into the top left corner; along the right edge a huge black cleaver-shaped sword with a white cloth-wrapped hilt (Zangetsu) planted upright in the stone pavement with a white horned hollow mask with red stripes leaning against it; black swallowtail butterflies (hell butterflies) flutter near both edges. The bottom of the picture is quiet stone pavement with petals. | 99 КБ |
| Магическая битва | Jujutsu High from Jujutsu Kaisen at night. A deep blue night sky with a bright full moon and misty cedar hills fills the middle of the picture. Along the left edge the red post of a torii gate covered with paper talisman seals with red brush marks, with a sacred rope and zigzag paper streamers reaching toward the top left corner; along the right edge a stone lantern glowing warm and, on a stone pedestal beside it, an open wooden box holding a mummified dark red finger with a black nail wrapped in seal paper; pale blue wisps of cursed flame float near both edges. The bottom of the picture is quiet stone pavement. | 73 КБ |
| Клинок | a wisteria grove from Demon Slayer at dusk. A violet evening sky with a big full moon and misty mountain ridges fills the middle of the picture. Long clusters of lilac wisteria hang down from the top left and top right corners and along both edges. Along the left edge a wooden post with a glowing paper lantern and a white fox mask with red markings hanging on it; along the right edge a katana with a black blade and a round guard stuck upright in the ground beside a wooden box with shoulder straps draped with a green-and-black checkered haori, and a black crow sitting on the box. The bottom of the picture is a quiet stone path with fallen petals. | 137 КБ |
| Атака титанов | the walled town from Attack on Titan at golden hour. A wide sky with big sunlit clouds fills the middle of the picture, and far below it the top of the gigantic stone Wall runs across as a pale band. Along the left edge the corner of a half-timbered house with a long hanging banner bearing the Wings of Freedom emblem - a white wing and a blue wing crossed on a shield; along the right edge a stone watchtower of the Wall with a cannon on top, and beside it a wooden post with a green hooded cloak with the Wings of Freedom on its back and two crossed long steel sword blades. The bottom of the picture is a quiet cobbled street. | 104 КБ |
| Человек-бензопила | a Tokyo backstreet from Chainsaw Man on a rainy evening. A red and orange evening sky with dark clouds and tangled power lines fills the middle of the picture. Along the left edge a public telephone booth glowing from inside with a bunch of white daisies in it; along the right edge a concrete wall with a glowing vending machine, and on a wooden crate in front of it sleeps a small round orange dog-like creature with a chainsaw blade on its forehead and a pull-cord handle on its back (Pochita); a chainsaw leans against the wall. The bottom of the picture is quiet wet asphalt with red reflections. | 120 КБ |
| Ванпанчмен | a city rooftop from One-Punch Man at sunset. A wide golden sunset sky with long streaked clouds fills the middle of the picture, with the hazy skyline and a colossal fortress tower far away and small. Along the left edge a clothesline pole with a yellow hero jumpsuit, a white cape and a pair of red rubber gloves hung out to dry, and red boots standing below; along the right edge a rooftop water tank with a bicycle with a green helmet and goggles leaning against it, and a small potted cactus on the parapet. The bottom of the picture is a quiet concrete roof. | 83 КБ |
| Хвост Феи | the Fairy Tail guild hall from Fairy Tail at sunset. A warm sunset sky with soft clouds fills the middle of the picture, with the town roofs and a cathedral far away and small. Along the left edge a stone tower of the guild hall with a long red banner bearing the white Fairy Tail guild emblem - a stylized fairy with a tail; along the right edge a wooden request board with blank paper notices and a ring of golden celestial spirit keys hanging on it, a street lamp, and a barrel on which sits a small blue cat with white wings (Happy) holding a fish. The bottom of the picture is a quiet cobbled square. | 132 КБ |
| Особые | a hall of rose-pink crystal at twilight. A violet twilight sky seen through a tall crystal arch fills the middle of the picture. Along the left and right edges stand tall faceted rose-pink crystal columns with crimson velvet curtains tied with golden cords; in the top corners hang golden ring chandeliers with small four-pointed crystal stars; dark red roses in vases stand at the foot of both columns. The bottom of the picture is a glossy floor with soft reflections. | 93 КБ |

## Фон сцены «верс собран», 2:3

Картинка во весь экран сцены (`.vc-bg`, fx.js `verseComplete`): другое место того же мира. Прежняя была горизонтальной
и на телефоне обрезалась до полоски. Заявка: «Vertical 2:3 background illustration for a mobile card game:» + сцена + хвост + общий стиль:

> The whole picture is one single continuous scene: no comic panels, no dividing lines, no split layout, no inset
> frames. Composition: a game card will cover the middle of the picture, so the scene is built like a frame around a
> calm open center - the main landmark and the sky are in the top quarter, tall elements run along the left and right
> edges, and the lower third is quiet ground.

У палубы Гоинг Мерри хвост свой: середина не пустая — в ней мачта («the middle holds only the plain mast and the sky»),
третьим образцом идёт обложка.

| Верс | Сцена | Правка: отсылки | Вес |
| --- | --- | --- | --- |
| Ван-Пис | the Going Merry, the small caravel of the Straw Hat Pirates from One Piece, sailing on a calm turquoise sea on a bright morning, seen by someone standing on its raised stern deck and looking forward along the ship. It is the same ship as in the THIRD reference image, drawn solidly and correctly like a real wooden ship. In the middle the single thick wooden main mast stands on the main deck and rises unbroken to the top of the picture; high on it sits the round crows nest with a small black pirate flag above it; the yard below the crows nest carries the big square white sail painted with a black skull and crossbones wearing a straw hat, which fills the top quarter; rope ladders run from the mast top down to the ship sides at the left and right edges. In the foreground at the left and right edges stand tangerine trees with orange fruit in wooden planter boxes on the stern deck, with a white wooden railing between them and wooden stairs going down to the main deck. Beyond the mast the main deck narrows to the raised bow deck, and above the bow rail rises the back of the figurehead - a carved white wooden sheep head with curled horns on a curved neck, a part of the ship, not a live animal. A straw hat with a red band hangs on a railing post at the right. The lower third is sunlit deck planks. Blue sky with tall white clouds, a tropical island on the horizon. Every part of the ship is connected and supported: the mast stands on the deck, the sail hangs from the yard on the mast, nothing floats in the air. | — | 154 КБ |
| Наруто | a street of a hidden ninja village on a sunny afternoon: wooden shops with cloth awnings, blank signboards and paper lanterns line both sides, a small noodle stand with a red curtain on the left, water tanks and power lines above the roofs, at the top a great tan cliff with giant carved stone faces under a blue sky, the sunlit street running through the middle to the bottom. | — | 174 КБ |
| Блич | a stone-paved alley between tall white plaster walls with grey tiled tops inside a white spirit city at sunset: the walls with heavy wooden gates and paper lanterns run along both sides, blossoming cherry branches lean in from the upper corners, at the top a huge white tower on a rocky hill under an orange and pink sky, petals on the open pavement below. | add references to Bleach: black swallowtail butterflies (hell butterflies) fluttering in the air along the alley; on the hilltop beside the white tower a tall wooden execution stand with a giant halberd (the Sokyoku); a huge black cleaver-shaped sword with a white cloth-wrapped hilt (Zangetsu) leaning against the wall at the lower left; a white horned hollow mask with red stripes lying on the pavement at the lower right. | 146 КБ |
| Магическая битва | the inner courtyard of Jujutsu High, the mountain sorcery school from Jujutsu Kaisen, at night: wooden temple corridors with hanging lanterns run along both sides, their pillars covered with paper talisman seals with red brush marks and tied with sacred ropes with zigzag paper streamers; at the top a red torii gate and a pagoda roof against a deep blue sky with a bright moon and cedar tops; on a stone pedestal at the lower left an open wooden box holding a mummified dark red finger with a black nail wrapped in seal paper; at the lower right a small dark cube covered with closed eyes; pale blue wisps of cursed flame float in the air; stone lanterns glowing warm, an open raked stone garden in the middle and bottom. | — | 153 КБ |
| Клинок | a stone path under a long wooden arbor covered with blooming lilac wisteria at dusk, from Demon Slayer: wooden posts with glowing paper lanterns along both sides, white fox masks with red markings hanging on the posts, heavy hanging flower clusters across the top with a full moon between them; at the lower left a wooden box with shoulder straps with a katana with a round black guard and a green-and-black checkered haori draped over it; a black crow perched on a lantern at the right; a huge round boulder split cleanly in two at the lower right; the open path running through the middle to a wooden mountain gate; glowing butterflies. | — | 213 КБ |
| Атака титанов | a cobbled street of the walled town from Attack on Titan at golden hour: half-timbered houses with red tiled roofs, wooden shutters and flower boxes line both sides, long banners with the Wings of Freedom emblem - a white wing and a blue wing crossed on a shield - hang from the houses; a stone bell tower on the right; across the top the gigantic stone Wall rising far above the roofs with cannons on rails along its top, under a sky with big sunlit clouds; at the lower left a wooden crate with omni-directional mobility gear - steel gas canisters, long sword blades in box sheaths and grapple hooks - and a green hooded cloak with the Wings of Freedom on its back hanging on a post; the open street runs through the middle to the bottom. | — | 176 КБ |
| Человек-бензопила | a narrow city backstreet in Tokyo on a rainy evening, from Chainsaw Man: concrete apartment buildings with pipes and air conditioners along both sides, a glowing vending machine and a public telephone booth with a bunch of white daisies inside on the left, a small cafe with a striped awning on the right; a small round orange dog-like creature with a chainsaw blade on its forehead and a pull-cord handle on its back (Pochita) sleeping on a wooden crate at the lower right; a chainsaw with a starter cord leaning against the wall at the lower left, a black necktie hanging on a pipe; tangled wires and a red evening sky at the top, open wet asphalt reflecting red and yellow lights below. | the big blank pale rectangle in the middle of the picture is wrong: replace it with the backstreet running on into the distance - more grey apartment buildings on both sides, utility poles with tangled wires, a few lit windows and the red rainy evening sky above them; and the pink neon sign with letters becomes a plain glowing blank sign without any letters. | 142 КБ |
| Ванпанчмен | a quiet abandoned residential district of a big city at sunset, from One-Punch Man: plain concrete apartment blocks with balconies along both sides, utility poles and wires; on a balcony at the upper left a clothesline with a yellow hero jumpsuit, a white cape and a pair of red rubber gloves hung out to dry; a bicycle with a green helmet and goggles leaning against a pole on the right; at the top the distant skyline with a colossal fortress tower in golden haze and the big low sun; an empty street in the middle with cracks and a huge round punch crater in the asphalt; a small potted cactus on a windowsill, weeds in the lower corners. | — | 100 КБ |
| Хвост Феи | the inside of the Fairy Tail guild hall tavern: tall wooden pillars and a gallery along both sides hung with red banners bearing the white Fairy Tail guild emblem - a stylized fairy with a tail; a high beamed ceiling with a big iron chandelier of candles at the top; a bar counter with barrels on the left with a ring of golden celestial spirit keys lying on it; a request board with blank paper notices on the right; a white scaly scarf hanging on the back of a chair; a small blue cat with white wings (Happy) napping on a table at the lower right; a glowing magic circle on the open wooden floor in the middle lit by sunbeams. | — | 134 КБ |
| Особые | a grand hall of rose-pink crystal at twilight: tall faceted crystal columns and crimson velvet curtains with golden trim along both sides, at the top a large four-pointed crystal star hanging from a golden ring chandelier under crystal arches with a violet twilight sky, a round stepped stage with golden rings on a glossy floor in the lower part, dark red roses in the lower corners. | — | 144 КБ |

## Пакеты, 2:3

Пакет рисуется на ровном цветном фоне и вырезается скриптом. Цвет фона — такой, какого нет у фольги: зелёный, у
оливкового пакета «Атаки титанов» — пурпурный, у жёлтого «Ванпанчмена» — синий. Заявка (в скобках — своё у пакета):

> A single foil booster pack of collectible trading cards, front view, standing perfectly upright and centered, filling
> about 92% of the picture height, on a completely flat solid pure <цвет фона> background with no shadow, no gradient
> and no floor. The pack is a glossy <цвет фольги> foil sachet with flat crimped serrated strips along its top and
> bottom edges. Front design: a tall arched illustration window in a thin golden frame takes the middle of the pack and
> shows <сценка в окне>, drawn in the same style as the reference images; above the window sits a round golden medallion
> with a five-petal cherry blossom; <украшения> decorate the foil around the window; a few sharp diagonal foil
> highlights. The reference images are style references only: copy their drawing style, do not copy their objects. Art
> style: clean modern colored manga illustration, crisp even black ink outlines, flat cel colors with simple two-tone
> shading, vivid colors, smooth color fields with almost no screentone, no cross-hatching, no noise. No text, no
> letters, no numbers, no people. Nothing but the pack on the plain <цвет фона> background.

| Набор | Фольга | Сценка в окне | Украшения | Фон | Правка | Обжим кончается (`PACK_CUT`) | Вес |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Ван-Пис | deep crimson red | a wooden pirate ship with cream sails riding a great curling blue wave at sunset | a golden compass rose, golden rope borders and small golden anchors | green | the ship in the arched window becomes the Going Merry, the ship of the Straw Hat Pirates from One Piece: a small rounded caravel with a white sheep figurehead with curled horns at the bow, white railings, one main mast with a big square white sail painted with a black skull and crossbones wearing a straw hat, a small lateen sail at the stern, a black pirate flag with the same straw hat skull at the top of the mast and tangerine trees on the rear deck, riding the same great wave; and the two golden compass roses in the upper corners of the pack become two small golden straw hats with a band. | 0,0667 | 135 КБ |
| Наруто | warm orange | the Hidden Leaf Village from Naruto at sunset: the red round Hokage residence with pagoda roofs under the Hokage Rock, a cliff with a row of giant carved stone faces | steel forehead-protector plates engraved with the Hidden Leaf swirl-leaf symbol, crossed kunai knives, shuriken stars and orange spiral swirls | green | — | 0,0725 | 143 КБ |
| Блич | midnight blue-black with a silver sheen | Zangetsu from Bleach, a huge black cleaver-shaped sword with a white cloth-wrapped hilt, planted in a grassy hill with a white horned hollow mask with red stripes leaning against it, black swallowtail hell butterflies flying around, and behind them the white towers of the Seireitei under a crescent moon | black swallowtail butterflies, white hollow masks with red markings, black crescent sword-slash arcs with red edges and drifting cherry petals | green | — | 0,0755 | 120 КБ |
| Магическая битва | deep indigo-violet | the gate of Jujutsu High from Jujutsu Kaisen at night: a red torii gate covered with paper talisman seals before a five-story pagoda, a huge golden eight-handled wheel floating above it and pale blue cursed flames around, and in the foreground an open wooden box with a mummified dark red finger wrapped in seal paper | paper talisman strips with red brush marks, round swirl-spiral school button emblems and jagged black lightning sparks with a red glow | green | remove the golden wheel above the torii gate completely - in its place the night sky with a pale full moon and the tops of the pagoda roofs; remove all four orange spiral leaf-shaped emblems from the foil - in their places draw small ornaments from Jujutsu Kaisen: an iron hammer crossed with long nails, and a small straw doll pierced with a nail. | 0,0700 | 118 КБ |
| Клинок | royal purple | a katana with a black blade and a round guard from Demon Slayer stuck upright in the ground before a huge round boulder split cleanly in two, a white fox mask with red markings hanging on its hilt, under hanging lilac wisteria and a full moon | bands of green-and-black checkered pattern, hanafuda earring cards with a red rising sun, lilac wisteria clusters and blue water wave arcs | green | — | 0,0745 | 138 КБ |
| Атака титанов | olive green | the gigantic stone Wall from Attack on Titan above a town with red roofs at sunset, with the huge skinless red face of the Colossal Titan peering over the top of the wall in clouds of steam | the Wings of Freedom emblem - a white wing and a blue wing crossed on a shield, crossed long steel sword blades and a golden key on a cord | magenta | — | 0,0738 | 137 КБ |
| Человек-бензопила | dark crimson | Pochita from Chainsaw Man, a small round orange dog-like creature with a chainsaw blade on its forehead and a pull-cord handle on its back, sitting on a rooftop above a city with utility poles under a red evening sky | steel chainsaw chains with sharp teeth as borders, pull-cord starter handles, white daisies and black neckties | green | — | 0,0545 | 135 КБ |
| Ванпанчмен | golden yellow | a rooftop from One-Punch Man at sunrise: a yellow hero jumpsuit, a white cape and a pair of red rubber gloves hang on a clothesline, red boots stand below, and behind them a city skyline with a colossal fortress tower and a huge round crater | red gloved fists with white impact starbursts, small white capes and bold red diagonal stripes | blue | — | 0,0755 | 143 КБ |
| Хвост Феи | crimson-magenta | the Fairy Tail guild hall, a castle-like building with red banners bearing the white Fairy Tail emblem - a stylized fairy with a tail - above a stone bridge at sunset, with a small blue cat with white wings flying in the sky | golden celestial spirit keys, glowing magic circles, small flames and four-point sparkles | green | — | 0,0738 | 149 КБ |
| стандартный | lilac purple | a pagoda among blooming cherry trees under a huge full moon | pink cherry blossoms and golden ribbon swirls | green | — | 0,0686 | 129 КБ |

Вырезка — `python tools/verse-art.py pack <верс> <исходник>`: фон убирается заливкой от краёв кадра (то, что того же
цвета внутри пакета, остаётся), у кромки прозрачность считается по доле фонового цвета, контур тушью у кромки
очищается от фона (генератор подкрашивает его зелёным), пакет ставится в кадр 660×1020 во всю высоту. Скрипт
печатает, на какой доле высоты кончается верхний обжим, но у обжима с продольными складками ошибается (берёт складку
посреди полосы) — долю нужно проверить глазами и вписать в `PACK_CUT` (app.js): по этой линии обжим срывается, когда
набор открывают. Новые пакеты шире прежних (60–64% высоты против 53%) — кадр тот же, пакет занимает его почти целиком.

## Лавка UWU, 2:3

Хозяин игры выбрал «перерисовать витрину». Здесь прежняя картинка показана генератору первым образцом, но только как
схема: вывеска и шесть мест под товары привязаны к ней в стилях (`.sv-sign`, `.sv-item` в visuals.css). Всё остальное —
новое, в рисовке островов (образцы два и три — пляж и новички): деревянная лавка у моря на закате, полосатый навес,
бумажные фонари. Места совпали с первого раза: вывеска — 10–90% ширины и 9–19% высоты, предметы — на 19 / 50 / 81%
ширины. Свечения фонарей (`.shop-glow`) переставлены под новые фонари, справа свечение включено. Заявка:

> Vertical 2:3 illustration for a mobile card game: the display front of a cozy card shop at dusk, seen straight on. Use
> the FIRST reference image only as a layout guide: keep the positions and sizes of its big parts exactly - the wide
> dark EMPTY rectangular sign board in a golden frame at the top (keep it empty and dark, no text), the long wooden
> counter across the middle with three display props standing in a row, the second shelf below with three more props in
> a row, and the cabinet with drawers at the bottom. Everything else is a new design drawn in the style of the SECOND
> and THIRD reference images: a striped red and cream fabric awning with a scalloped edge at the top, strings of small
> glowing paper lanterns, a big window behind the counter looking out on a seaside town street at sunset with warm lit
> windows, potted flowers and green plants, stacks of gift boxes, a small lucky cat figurine, hanging bundles of blank
> paper tags; the six display props are low pedestals - an embroidered cushion, a small wooden chest, a stack of books,
> a lacquer tray, a folded cloth and a carved wooden stand. Art style: clean modern colored manga illustration, crisp
> even black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural
> colors - warm honey wood, cream and red fabric, warm lantern light. Richly detailed but clean and readable, no heavy
> cross-hatching, no noise. No people, no characters, no text, no letters, no logos, no UI.

Щель у левого края. Генератор не довёл лавку до края кадра: слева, между стойкой с полками и краем картинки, осталась
полоска шириной 3% с морем и закатным небом. В игре витрина идёт во всю ширину экрана, и полоска читалась как дыра
(хозяин игры: «дырку эту пофикси»). Закрыта без новой генерации: лицевая доска стойки отражена зеркально и растянута до
края кадра — от кромки навеса до кромки прилавка, синяя кайма у контура перекрашена в тушь (стенд Claude, `shopfix.py`).
Картинка та же, вывеска и места не сдвинулись. В новую заявку на витрину дописать: «the wooden frame of the shop reaches
both side edges of the picture, no sea or sky is visible beside the shop».

Фонарики. Они мерцают вразнобой (хозяин игры: «подсветку на фонариках в лавке, чтоб хаотично мигали»). На картинке 14
бумажных фонарей: по пять на гирляндах слева и справа от вывески и по два внутри лавки. У каждого своё пятно тёплого
света — `<u>` в `.shop-fx`, 15% ширины сцены; место — центр бумаги фонаря в % картинки (`--x` / `--y` в visuals.css;
стенд Claude `lamps/centers.py` находит центры по насыщенному жёлтому). Мерцание — три неровных рисунка
`shopLampA/B/C` (свет держится, коротко проседает, вспыхивает); у каждого фонаря свой рисунок, своя длина круга
(2,3–4,9 с) и свой сдвиг, поэтому вместе они не совпадают. Меняется только прозрачность, без наложения и фильтров;
в лёгком режиме и при «меньше движения» свет стоит. Замер при ×4 CPU (лавка, три пары попеременно, стенд
`lamps/lamps.py load`): главный поток 7,3 → 7,4 мс/с, пересчётов стилей 0, бегущих анимаций 79 → 93. Новая картинка
витрины — переставить места фонарей (их число — в `fxl`, app.js).

## «Геншин Импакт» (30.11.2026)

Десятый верс. Хозяин игры на вопрос «чем рисовать картинки верса»: «Nano Banana Pro» — то есть на сайте по безлимиту, без
ролика-петли обложки (Kling — за кредиты). Петлю он попросил следом: «и давай анимируем баннер в киллинг» — Kling 4.0, два дубля по 12,5 кредита (строка «Геншин Импакт» в таблице петель выше; заявка — `verse-kit/kling/kcov.py genshin`), Геншин в `LOOP_BANNERS`. Заявки — в
`E:\uwu-trial\verse-kit\genshin.py` (общие куски берёт из `kit.py`, рубашки — из `scenes/verse-backs/prompts.py`, плашки и рамки —
из их `sheets.json`), исходники — `verse-kit/out/genshin/`. Образцы — те же острова (обложка и «верс собран» — пляж и новички,
пакет и фон под карточку — сакура и новички). Отсылки — только вещи и места Тейвата, по месту на картинку; людей нет (Статуя
Семи — каменная), существа — слаймы:

| Что | Место | Что узнаётся |
| --- | --- | --- |
| обложка | Мондштадт на закате | Статуя Семи с сияющей сферой в ладонях, точка телепортации (обелиск с парящим голубым кристаллом), Мондштадт на острове в озере — собор, мельницы, длинный мост; два слайма; примогемы в воздухе; слева в небе — Селестия (остров с белыми руинами и ореолом) |
| пакет | Инадзума ночью | Священная сакура на горе, тории и крыши храма Наруками, фиолетовые молнии; на фольге — примогемы и семь «глаз бога» в цветах стихий |
| фон под карточку | Ли Юэ, Праздник морских фонарей | красный павильон с фонарями слева, каменный столп Цзюэюнь с сосной и Нефритовый дворец на скале справа, небесные фонарики над гаванью, примогем на перилах |
| «верс собран» | Фонтейн днём | Опера Эпиклез с золотой крышей над городом, водопады, дома с мансардами, синие розы, латунные фонари, фонтан, мек (заводной робот с одним глазом) |

Всё вышло с первого раза. Обложка, фоны и пакет вырезаны `tools/verse-art.py` как у остальных. Пакет: скрипт назвал долю обжима
0,0529 (конец продольных складок), а линия срыва у прежних пакетов — нижний шов обжима (у «Хвоста Феи» — ровно на нём): у
Геншина шов на 66–67-й строке из 1020 — в `PACK_CUT` 0,0657. Рубашка, плашка «Знатока», рамка профиля и значок верса — свои
описания (`verse-backs.md`, `title-plates.md`, `profile-frames.md`, `arena-lobby.md`).

## В игру

```
python tools/verse-art.py cover <верс> <исходник>    # обложка 1280x720
python tools/verse-art.py card <верс> <исходник>     # фон под карточку 800x1000
python tools/verse-art.py verse <верс> <исходник>    # фон «верс собран» 720x1080
python tools/verse-art.py pack <верс> <исходник>     # пакет 660x1020 + доля обжима
python tools/verse-art.py shop <исходник>            # лавка 1024x1536
python tools/verse-art.py all <папка>                # всё разом: <верс>-cover.png, -card.png, -verse.png, -pack.png, shop.png
python tools/thumbs.py                               # мелкие копии обложек (banners/sm)
```

Потом поднять `?v=` (с ним картинка кэшируется у игроков навсегда): обложки и фон «верс собран» — `?v=2` (app.js,
phase2.js, fx.js), фон под карточку — `?v=1` (`openSheet` в app.js), пакеты — `?v=2` (`packCover` в app.js), лавка —
`?v=4` (visuals.css), ролики обложек — `?v=2` в `data-loop` (app.js). Доли обжима — в `PACK_CUT` (app.js). Новый верс:
те же пять заявок со своими сценой и отсылками, образцы стиля — острова.

Проверка на экранах — стенд Claude `E:\uwu-trial\verse-kit` (`ui.py`: вкладка круток с каждой обложкой, карточка тянки
с фоном каждого верса на 375×560, 390×700 и 430×860, каждый пакет в сцене открытия набора с приподнятым обжимом,
лавка с замером мест, сцена «верс собран»).
