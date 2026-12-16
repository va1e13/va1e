# Значки гильдии и окно «Настройки гильдии» (19.11.2026)

Хозяин игры прислал снимок окна «Настройки гильдии»: «оформи эту страницу и в нано банане нарисуй значки». Значок гильдии до
этого рисовался SVG в `public/guild.js` (щит в два тона и белый символ, 8 форм × 8 цветов из `GUILD.emblem`).

Nano Banana Pro на сайте Higgsfield с безлимитом, образец рисовки — набор значков `E:\uwu-trial\scenes\profile-icons\ref\ref-family.jpg`
(свиток, мешочек, щит, подарок на зелёном). Исходники и нарезка — `E:\uwu-trial\scenes\guild-emblems\` (заявки целиком — `prompts.txt`).

## Лист A — щиты (4x2, 16:9)

«A sprite sheet of eight separate game icons arranged in a neat 4x2 grid on a flat solid pure green (#00FF00) background … Each icon
is a guild crest: the SAME heraldic shield in all eight cells … with a thin golden rim, the shield body filled with lilac-violet in two
tones (left half light lilac, right half deeper violet with screentone dots), and one big bold symbol in the middle … cream-white …
1 star, 2 heart, 3 crown, 4 crescent moon, 5 flame, 6 lightning bolt, 7 five-petal flower with a small round golden center, 8 faceted
diamond gem. The symbols are cream-white only …» — взят первый лист (`raw/emblems-1.png`): силуэты одинаковые (634–641 × 561–564 px).

Цвета не рисуются заново, а перекрашиваются из этого листа (`make.py raw/emblems-1.png <public/visuals/emblems>`): сиреневые точки
тела щита (оттенок 255–335°, насыщенность OKLCH больше 0,045) переводятся в цвет гильдии — светлота ложится между светлым и тёмным
тоном цвета (`COLORS` в guild.js) так же, как у нарисованного сиреневого между его половинами, насыщенность — в той же доле. Так у
всех 64 значков один рисунок, обе половины щита и скринтон. Золотая кайма и кремовый символ не трогаются; у золотого щита кайма
уходит в серебро (золото на золоте не читалось), у его цветка серединка тоже серебряная. Один масштаб на все восемь, щит — 92%
высоты значка, 192 px, webp q90. `gold.webp` — подложка значка гильдии 10-го уровня: общий силуэт щитов, расширенный на 7%,
золотом сверху вниз и с контуром тушью, холст на 24% шире значка (`.ux-g-em.gold::before { inset: -12% }`).

## Лист B — «Кто может вступить» и шапка (2x2, 1:1)

Одна и та же арочная дверь замка в трёх состояниях и рамка на мольберте: открыта, внутри тёплый свет, над аркой сердечко
(`icons/door-open.webp` — «Открытая»); закрыта, молоток-сердце и записка на двери (`door-knock` — «По заявке»); заперта золотым
замком на цепи (`door-lock` — «Закрытая»); золотая рамка с картиной зала гильдии и розовой кнопкой «плей» (`picture` — «Загрузить
картинку или гиф» в «Шапке гильдии»; до этого там стояла записка `note` — она у нас значит записку на доске обмена). Все четыре —
с первого листа (`raw/doors-1.png`). Нарезка — `cut_doors.py`: ключ по «лишнему зелёному» (G − max(R, B)) — свет на полу у
открытой двери смешан с фоном, простой ключ по расстоянию до цвета фона (`cut_chat.py`) оставлял под порогом салатовую полосу и
бирюзовую кайму по контуру.
