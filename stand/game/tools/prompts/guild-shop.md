# Магазин гильдии: вещи, витрина, закрытое место (19.11.2026)

Хозяин игры на разбор вкладки «Магазин» гильдии: «все пункты и нарисуй для +4 +7 и +10 разные и подходящие по стилю и чтобы не
были похожи на те что сейчас используются на статах типо грации стиля и тд». Всё — Nano Banana Pro на higgsfield.ai с Unlimited, 2K.
Исходники и нарезка — `E:\uwu-trial\scenes\guild-shop` (`raw/`, `ref/`, `cut_items.py`).

## Вещи — `public/visuals/items/<вид>-<качество>.webp` (192 px)

Лист 4×3 на зелёном, 4:3 (`raw/items-1.png`), образец — набор значков (`ref/ref-family.jpg`: свиток, мешочек, щит, подарок).
Столбцы — виды (`ear`, `cape`, `neck`, `shoes`), строки — качество: 1 — +4%, 2 — +7%, 3 — +10%. Взят первый лист целиком.

- +4% — бронза и медь, простые формы, один янтарный камень; накидка — пыльная роза с бронзовой пуговицей, туфля — роза с пряжкой.
- +7% — серебро, жемчуг, сиреневые камни; накидка — лавандовый бархат с серебряной вышивкой, туфля — серебряный ремешковый каблук.
- +10% — золото с филигранью, крупные розовые камни-сердца, искорки; накидка — пурпурная с золотой каймой и застёжкой-сердцем,
  ожерелье — золотой воротник с сердцем, туфля — золотая хрустальная с крылышком.

Чтобы не путались со значками характеристик: туфли — каблук сбоку, а не пуанты (пуанты — Грация); накидка — плащ с капюшоном со
спины, а не платье (платье — Стиль); духи (Шарм), звезда (Харизма) и зеркальце (Красота) ни на что не похожи.

Заявка одним абзацем: «A sprite sheet of twelve separate small game item icons arranged in a 4x3 grid (four columns, three rows) on a
flat solid pure green (#00FF00) background; the whole background is bright green, not white. Reference image 1 shows icons from the
same mobile game set: match their style exactly… The four columns are four kinds of accessories… column 2 a short hooded cloak seen
from behind… not a dress, no sleeves, no bow; … column 4 a single high-heeled stiletto pump seen from the side - not ballet shoes, no
ribbons. The three rows are three quality levels of the same four accessories, each row clearly different in design and richness, not
just recolored: row 1 (simple) - warm bronze-copper metal… row 2 (rare) - polished silver metal with white pearls and lilac gems… row 3
(best) - shining gold metal with ornate filigree, large faceted pink heart-shaped gems… All sparkles are four-pointed, never
five-pointed stars.»

Нарезка — `cut_items.py` (ключ по расстоянию до цвета фона, как `cut_chat.py`; в клетке — самый большой кусок и искорки).

## Витрина — `public/visuals/guild-shop.webp` (900×1084)

3:4, образец — табло битвы `visuals/war-board.webp` (`ref/ref-board.jpg`): «the front of a guild boutique display cabinet standing on
that stage… a small arched crest on top holding one wide empty blank gold plaque, and below it exactly four equal display niches arranged
in a 2x2 grid… one small round velvet cushion… one empty blank small gold plaque fixed to the cabinet frame right under the niche…
All four niches and all plaques are completely empty». Взята первая (`raw/scene-1.png`), кадр — верхние 90% (пол сцены ниже
основания шкафа срезан). Места в % картинки — комментарий блока WAR19G в skin.css; перерисовал шкаф — перемерь.

## Закрытое место — `public/visuals/guild-shop-drape.webp` (360 px)

Лист 2×2 на зелёном, 1:1, тот же образец: «a piece of plum velvet cloth draped like a small curtain, hanging from a short gold rod,
gathered in the middle with a gold rope and tassel, with a closed gold padlock shaped like a heart». Взят первый вариант (простая
ткань, замок по центру — читается и в нише 90 px). Посреди очереди сайт показал проверку Cloudflare «Quick check» — её проходит
только хозяин игры.

## Шапка вкладки «Вещи» — `public/visuals/items-hero.webp` (1200×509)

21:9, образцы — шапка Перековки `visuals/forge-hero.webp` (рисовка и широкий кадр) и лист вещей (`ref/ref-items.jpg`): «the palace
dressing room of the waifus. On the right two thirds: a vanity table with a large oval mirror framed by round warm light bulbs, small
velvet jewelry stands… drop earrings and a gold heart necklace, an open wardrobe with three short hooded cloaks on hangers (dusty rose,
lavender and royal magenta), and a low shelf with three high-heeled shoes (rose pump, silver strappy heel, golden glass slipper with a small
wing). These accessories look exactly like the ones in reference image 2. The left third of the picture is calm and darker… so a title can
be written over it later. No people, no mannequins, no dresses, no text». Взята первая (`raw/hero-1.png`), в игре — `background-size: cover`,
`center 62%`, текст слева на затемнении, как у Перековки.

## Шкатулка с вещью — `public/visuals/jewelbox-closed.webp` и `jewelbox-open.webp` (512×512)

Вторая пачка магазина (19.11.2026, «4 8 9 10 12»): сцена открытия шкатулки — та же, что у сундука дня, со своей парой картинок.
Лист 2×1 на зелёном, 16:9, образцы — значок `icons/jewelbox.webp` на зелёном (`ref/ref-jewel.jpg`) и набор значков: «two large
separate versions of exactly this jewelry box side by side, the same size and the same three-quarter angle… on the left - the box
closed… on the right - the same box opened: the lid with the pink gem lifted back on its gold hinge, the inside lined with violet
velvet, a soft warm golden glow rising out of the box… the box itself empty». Взят первый (`raw/jewel-1.png`). Нарезка —
`cut_jewel.py`: обе с общим дном и серединой корпуса (в сцене шкатулка не прыгает); золотое свечение генератор смешал с зелёным
фоном — где зелёный заметно сильнее красного и синего, пиксель перекрашен в тёплое золото с прозрачностью.

## Гнёзда вещей — `public/visuals/items/socket-0…3.webp` (192 px)

Хозяин игры: «давай оформим гнезда предметов». Лист 2×2 на зелёном, 1:1, образцы — лист вещей (`ref/ref-items.jpg`: три металла)
и набор значков: «four separate round jewelry medallion sockets - the empty item slots… Top left: a round bronze-copper bezel, simple,
with a few small rivets. Top right: a round polished silver bezel set with a ring of small white pearls. Bottom left: a round shining
gold bezel with ornate filigree and four small pink heart-shaped gems… Bottom right: an empty, unused socket - a round dark plum velvet
disc with only a thin dull gold rim… The middle of every medallion is a flat dark violet velvet disc… completely empty». Взят первый
(`raw/sockets-1.png`), нарезка — `cut_sockets.py` (все четыре в одном квадрате: середина и край совпадают при смене оправы).
