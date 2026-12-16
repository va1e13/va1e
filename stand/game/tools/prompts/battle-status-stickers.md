# Значки состояний в бою: «Смущена» и «Спит» (19.11.2026)

Хозяин игры: «сгень для смущения еще отдельный значок с текстом и для сна». До этого смущение на карте было значком-румянцем
«////» в кружке 22 px (`ST_EMB`, `.em.st-ic`), сон — голым словом «спит» (`.ux-sl`). Теперь оба — нарисованные наклейки с
надписью (табличка в рисовке набора значков, а не CSS-плашка: [[uwu-text-off-the-art]]), у английского игрока — свои картинки
с английским словом («Flustered», «Asleep» — слова из `i18n-en.js`).

Nano Banana Pro на higgsfield.ai (Unlimited, 2K), лист 2×2 на зелёном, 1:1. Образцы:
1. набор значков (`scenes/profile-icons/ref/ref-family.jpg`: свиток, мешочек, щит, подарок) — рисовка;
2. четыре слова шрифтом игры (M PLUS Rounded 1c 800) тушью на зелёном, по своим клеткам — `scenes/st-badges/ref-words.jpg`
   (`scenes/st-badges/make_ref.py`): чтобы буквы, особенно кириллица, шли ровно по образцу.

Заявка (одним абзацем — переносы строк ломают сверку длины в поле сайта):

> A sprite sheet of four separate small game status stickers arranged in a 2x2 grid on a flat solid pure green (#00FF00) background; each sticker sits in the middle of its own quarter with wide empty green margins, nothing touches the picture edges or another sticker. Reference image 1 shows icons from the same game set: match their hand-inked manga line art (dark violet-black ink #160b2a outlines of varying weight), flat pastel colors, soft halftone screentone shading and lilac-pink palette exactly. Reference image 2 shows the exact four words in their places on the sheet: copy each word letter by letter, Russian Cyrillic in the top row, English in the bottom row. Each sticker is a small horizontal status label from an anime card battle game, slapped onto a character card when she cannot act this turn: a chunky rounded plate about 2.6 times wider than tall, drawn straight (not tilted), a thick ink outline with a slight hand-drawn wobble, a light screentone gradient inside, and the word hand-lettered big and bold in solid dark ink #160b2a in the style of the rounded bold letters of reference image 2, the letters filling about half of the plate height, perfectly spelled and clean, readable at a small size; the letters are solid ink only — no outline in another color, no colored drop shadow, no offset double, no glow. Top-left: «Смущена» (embarrassed) on a soft pink plate, at its left end three short diagonal blush strokes «///» in deeper rose like blushing cheeks in manga, and one tiny pale-blue sweat drop at the top-right corner. Top-right: «Спит» (asleep) on a pale periwinkle-blue plate with soft cloud-like bumps along its top edge, a small golden crescent moon tucked at the left end and a small «z z» in ink rising from the top-right corner. Bottom-left: exactly the same pink sticker as top-left, same size and details, only the word is the English «Flustered». Bottom-right: exactly the same blue cloud sticker as top-right, same size and details, only the word is the English «Asleep». Flat 2D, minimal, cute and feminine, no 3D, no gloss, no sparkles, no hearts, no other text, no characters, no faces.

Сердечко не просим: сердце в игре — лайк.

Итог: первый же лист взят (задание 76c9fdb2…, `scenes/st-badges/raw/sheet-1.png`) — все четыре слова написаны верно, буквы тушью без
двойника. Нарезка — `scenes/st-badges/cut.py raw/sheet-1.png` → `public/visuals/icons/st-emb.webp`, `st-sleep.webp`,
`st-emb-en.webp`, `st-sleep-en.webp` (общий масштаб 0,25 от листа: 246×121 и 242×140, пары ru/en одного размера). Ключ — по
«лишнему зелёному», как у конверта: ключ по расстоянию до фона оставлял тёмно-зелёную кайму по контуру и зелёные «zZ».
В коде — `stTag` в app.js (картинка по `lang()`), стили — «наклейки состояний» в skin.css: низ наклейки на 80 % высоты карты, над
звёздами и именем, ширина `clamp(68px, 62%, 88px)` — заглавные на картинке 12,7 % её ширины, не мельче кегля 12 px. Проверка на
стенде 8102 — `scenes/st-badges/check.py <ru|en> <ширина> <высота> <снимок>` (состояния подменяются в ответе battle/start,
бой — `?scene=abilities&manual=1`, свой профиль браузера).
