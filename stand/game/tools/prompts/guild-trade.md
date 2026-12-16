# Доска обмена гильдии: шапка и значки (19.11.2026)

Разбор вкладки «Обмен» гильдии, п. 12 (хозяин игры: «1 2 3 4 6 7 8 9 10 11 12 13 сцену 14 15»). Всё — Nano Banana Pro на
higgsfield.ai с Unlimited, 2K. Исходники и нарезка — `E:\uwu-trial\scenes\guild-trade` (`raw/`, `ref/`, `cut_icons.py`).

## Шапка — `public/visuals/trade-board.webp` (1200×509)

21:9, образцы — шапка «Вещей» `visuals/items-hero.webp` (рисовка и широкий кадр с тёмной левой третью, `ref/ref-items-hero.jpg`) и
шкаф магазина `visuals/guild-shop.webp` (театр, `ref/ref-shop.jpg`). Заявка одним абзацем: «…The scene is the guild trading notice
board of the waifus' palace theatre. On the right two thirds: a large notice board in an ornate gilded frame standing on the stage;
its surface is deep plum velvet with seven small blank cream paper notes and two blank card-shaped tags pinned to it by round gold push
pins with little pink hearts, and a few thin gold threads link some pins like a trading map; on top of the frame a small gold crest with
two curved arrows chasing each other in a circle (an exchange symbol) around a pink heart gem; warm round light bulbs along the top edge
of the frame, heavy purple velvet curtains with gold tassels on both sides, a few floating pink sparkles and petals. All notes and tags
are completely empty… The left third of the picture is calm and darker - a dim stage with soft curtain folds and a faint spotlight
haze - so a title can be written over it later. No people…» Взята первая (`raw/hero-1.png`), в игре — `background-size: cover`,
`72% 38%`, заголовок слева на затемнении (блок TRADE19 в skin.css).

## Значки — `public/visuals/icons/pin.webp`, `swap.webp`, `note.webp` (160 px)

Лист 2×2 на зелёном, 1:1 (`raw/icons-1.png`), образец — набор значков (`ref/ref-family.jpg`): булавка с розовой головкой-сердцем
(записки на доске), знак обмена — две золотые стрелки по кругу с розовым и сиреневым камнями и сердцем (плашка «?»), записка с
загнутым углом на той же булавке («Повесить объявление», «Твоё объявление»), скрещённые осколки (не взяты: серый ореол от зелёного
свечения, в игре не нужны). Первая заявка вернулась «Failed · Credits refunded», та же вторым нажатием прошла. Нарезка —
`cut_icons.py` (ключ как у `cut_items.py`).
