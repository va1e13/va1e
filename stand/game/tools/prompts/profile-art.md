# Профиль: паспорт и витрина (17.11.2026)

Хозяин игры про паспорт и витрину профиля: «сгенерируй в нано банане сюда чтото поинтереснее и лучше в нашем стиле». Прежние
картинки — однотонные фиолетовые (`visuals/profile/passport.webp`, `stage.webp` с отдельными пьедесталами `ped*.webp`) — остались
для «Лидеров» и запасом; в своём профиле теперь `passport-2.webp` и `stage-2.webp`. Карточка игрока (`.pp-v2`) — свой набор
`visuals/profile/friend/*`, её не трогали.

Nano Banana Pro (Higgsfield, Unlimited, 2K). Образец рисовки — сцена «Поделиться командой» (`E:\uwu-trial\scenes\share-bg\team-2.png`,
загружена уменьшенной `ref-team-stage.jpg`). Исходники и черновики — `E:\uwu-trial\scenes\profile-art`.

## Паспорт — `passport-2.webp` (900×1200, исходник `n4.png`, 3:4)

Паспорт плотный: карта-аватар, ник, уровень, полоса трофеев и кнопки закрывают середину. Первые два варианта (гримёрка с
зеркалом в лампочках — `n1.png`; золотая звезда-вывеска и букет — `n2.png`) ушли за карту-аватар, видно было только занавес и розы
за фишками. Взят вариант с рисунком по краям:

> Use reference image 1 only as the art style: manga-style cel illustration with dark ink outlines, flat colors, screentone and soft warm
> light, in deep plum, purple, pink, warm gold and cream. Draw a vertical decorative background for a player's profile card styled as a
> glamorous theater star pass: a deep plum velvet backdrop with a soft radial burst of gold light rays coming from the upper left corner,
> a row of warm glowing round marquee light bulbs running along the very top edge and another row along the very bottom edge,
> pink-purple velvet curtain swags with gold tassels hanging in both top corners, small golden stars and sparkles scattered only near the
> edges, and a thin ornate gold frame line around the whole picture with decorative corners. The middle of the picture is calm and dark
> with no objects at all, left empty for a card and text. No people, no characters, no text, no letters, no numbers, no logos.

В CSS — `100% 100%`: рамка и лампочки совпадают с краем плашки на любой высоте (на 360 px чуть вытянуты по вертикали).

## Витрина — `stage-2.webp` (1100×738, исходник `n5.png`, 3:2)

Первый вариант (`n3.png`: золотая арка, розовые занавесы, звёздное небо с месяцем, три прожектора, букеты и лепестки) удался, но
боковые пьедесталы стояли у самого центрального — карты не помещались. Второй — та же картинка образцом и одна правка:

> Repeat reference image 1 exactly: the same theater stage with the golden arch, pink velvet curtains, starry night backdrop with the
> glowing crescent moon, three spotlights, bouquets and rose petals at the front, the same art style, colors and composition. Change only
> one thing: move the two lilac side pedestals far apart toward the left and right sides of the stage, so the left pedestal stands at
> about one sixth of the picture width and the right pedestal at about five sixths of the picture width, while the golden pedestal stays in
> the center. …

Пьедесталы нарисованы на картинке — карты стоят на них по замеренным местам (`.pv2-moon` в skin.css, сетка 5 % поверх исходника):
середины пьедесталов — 24,1 / 50 / 75,8 % ширины, верх площадок — 73,4 % (боковые) и 67,9 % (золотой) высоты. Картинка 3:2 показана в
рамке 4:3 увеличенной (`auto 120%`, сдвиг `50% 70%`): так пьедесталы крупнее и шире расставлены. Перерисовал фон — перемерь места.

Грабли: в том же аккаунте Higgsfield параллельно генерировал хозяин игры — «самая новая картинка в галерее» оказалась его фотографией.
Свои результаты отличать по формату (3:4, 3:2) и смотреть только их; чужие сразу удалять.

## Карточка игрока — «лунный сад» (17.11.2026)

Хозяин игры про паспорт, витрину и команду в карточке игрока («Как видят другие» и чужие профили): «давай эти фоны тоже
перерисуем». У карточки своя тема — серебро, жемчуг и розовый кварц вместо золота (`.pp-v2` в theme.css), её оставили; рисунок
и места пьедесталов — от новых картинок своего профиля и вкладки «Команда». Nano Banana Pro (Unlimited, 2K), два образца: 1 —
что повторить, 2 — прежняя лунная сцена `friend/stage.webp` (только палитра). Образцы и исходники — `E:\uwu-trial\scenes\profile-art\friend`
(`ref-*.jpg`, `raw/g1…g3.png`).

- **Паспорт** — `friend/pass-2.webp` (900×900, 1:1: паспорт карточки ниже своего, картинка 3:4 в `100% 100%` сплющила бы лампочки),
  образец `n4.png`: «Redraw reference image 1 as a square decorative background … in a moonlit moon garden palette: … pale full moon
  peeks in [upper left], … pearl-white marquee light bulbs along the very top edge and … the very bottom edge, rose-quartz pink velvet
  curtain swags with silver tassels …, thin ornate silver frame … The middle of the picture is calm and dark …».
- **Витрина** — `friend/stage-2.webp` (1100×738), образец `n5.png`: «Repeat reference image 1 exactly … the same three pedestals in exactly
  the same places and sizes … Change only the colors and the light to a moonlit moon garden mood like reference image 2: the arch in silver
  and pearl, rose-quartz curtains, a big pale full moon instead of the crescent, … the center pedestal pearl-white with rose-quartz trim».
  Места карт — те же `.pv2-moon` (пьедесталы сели туда же), в CSS только своя картинка.
- **Команда** — `friend/team-stage.webp` (1080×1080, q76), образец `scenes/team-stage/stage-b2.png` (сцена вкладки «Команда»): то же
  «Repeat reference image 1 exactly … three round pedestals in the back row and two smaller round pedestals in front …» с лунной
  палитрой. Места — как `.tm-stage` (подиум 28 % ширины на 44,6 %, запас 21 % на 83,1 %, x 16,9 / 50 / 83 / 33,4 / 66,5), разметка —
  `.pt2-stage.pt2-moon` в phase2.js; отдельные пьедесталы `friend/ped*.webp` и цифры 1-2-3 в карточке сняты (`friend/ped.webp` остался
  у подиума «Лидеров»).

«Repeat reference image 1 exactly … change only the colors» Nano Banana Pro держит: пьедесталы во всех трёх картинках встали на те же
места, перемерять не пришлось (проверка — середины и низ карт в снимке совпали с площадками).

## «Позови друга» — `invite.webp?v=2` (17.11.2026)

Хозяин игры про плашку «Позови друга» в профиле: «и это перегень». Тот же файл `visuals/profile/invite.webp` (1000×667, 3:2,
`?v=2` в theme.css: картинка во всю ширину плашки сверху, ниже — затемнение под награды). Nano Banana Pro, три образца: 1 — прежний
фон (раскладка), 2 — исходник паспорта `n4.png` (рисовка и палитра), 3 — новый закрытый конверт сцены подарков (`reward-envelope.webp`
на тёмном). Исходники — `E:\uwu-trial\scenes\profile-art\invite` (`i1.png`, `i2.png`).

Первый вариант (`i1.png`) опустил ленту с конвертами в середину — конверты легли за заголовок «Позови друга» и подпись. Взят второй
(`i2.png`), заявка начинается с раскладки: «Use reference image 1 for the layout and keep its layout exactly: the satin ribbon with the
flying envelopes runs only through the top quarter of the picture, from the top left curtain to the top right corner, and the envelopes
stay close to the top edge, exactly where they are in reference image 1 …» и «Everything below the top quarter, except the spotlight beam
on the left and the drapes at the sides, is calm dark plum velvet with no objects at all, left empty for text». Генератор добавил ряд
лампочек по верху, как у паспорта, — оставили. Проводница на плашке — прежняя картинка поверх фона, золотой прожектор падает на неё.
Перерисовал фон — проверь, что лента не заходит под заголовок на 360 и 390 px.

## Подиум «Лидеров» — `podium-2.webp` (17.11.2026)

Разбор вкладки «Лидеры», хозяин игры: «Все пункты», среди них — подиум топ-3 в новой рисовке, на нарисованных пьедесталах
золото / серебро / бронза, аватары стоят на них. Прежний подиум — плоские плашки на `stage.webp`; теперь `visuals/profile/podium-2.webp`
(1100×738, q82, исходник `E:\uwu-trial\scenes\profile-art\leaders\pod1.png`, 3:2). Nano Banana Pro (Unlimited, 2K), образец — исходник
витрины `n5.png`:

> Repeat reference image 1 exactly: the same theater stage with the golden arch, pink velvet curtains, the starry night backdrop with
> the glowing crescent moon … the same three round pedestals in exactly the same places and sizes … Change only the colors of the three
> pedestals: the center pedestal shiny gold …, the left pedestal polished silver …, the right pedestal warm bronze … No people, no
> characters, no text …

Пьедесталы снова сели на те же места — места аватаров те же, что у витрины (`.lb-moon .pd1…pd3` в skin.css: x 15,2 / 50 / 84,8 %,
низ аватара 25,9 / 32,5 / 25,9 % от низа сцены в рамке 4:3, картинка `auto 120%` со сдвигом `50% 70%`); над аватаром — ник и число,
у 1-го места корона, медаль — на передней стенке пьедестала. За ником 1-го места месяц — у ника и числа мягкий тёмный ореол.
Перерисовал фон — проверь, что аватары стоят на площадках (снимок сцены на 360 и 390 px).

## Таблички ников на подиуме — `plate-1…3.webp` (17.11.2026)

Ник над аватаром прошёл пять видов: ореол-тень («черные прозрачные полосы под никами»), таблички из металла целиком («стремно и не
эстетично добавь вкуса дизайнерского»), подписи под сценой («Нет давай переделаем ники сделаем сверху и оформим»), косая бархатная
табличка кодом («красиво сделай под наш дизайн вписывающийся в этот подиум»). Принята табличка из рисовки самой сцены: Nano Banana Pro,
образец — `scenes/profile-art/leaders/ref-podium.jpg` (сцена подиума), лист 16:9 на зелёном, три таблички столбиком:

> Use reference image 1 only for the art style and palette: the same manga-style cel illustration with bold dark ink outlines, flat colors,
> soft screentone and warm theater light; ornaments like its golden arch, polished gold, silver and bronze like its three round pedestals,
> deep plum velvet. Draw a sprite sheet of three separate horizontal theater nameplates stacked one under another … Each nameplate is a
> long horizontal plaque about six times wider than tall: a deep plum velvet center band inside a metal frame; the frame has small ornate
> scroll curls and a tiny gem only at the far left and far right ends; the whole long middle part of the plaque is plain and perfectly
> straight … so the middle can be stretched. Top plaque: shiny gold frame with tiny pink heart gems … Middle: polished silver … lilac
> gems. Bottom: warm bronze … amber gems. …

Исходник — `scenes/profile-icons/raw/plates-1.png`, нарезка — `scenes/profile-icons/cut_plates.py` (высота 120 px). Замер: завиток на
концах кончается на 53–57 px из 120, бархат — 21–79 % высоты; в CSS `border-image: … 0 58 fill / 0 13px` (ширина конца — 0,483 высоты
таблички), середина тянется под ник. Блики на рамке идут косо, но при сжатии середины это не видно. Перерисовал — перемерь срез.
