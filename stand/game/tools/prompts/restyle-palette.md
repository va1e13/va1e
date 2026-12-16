> УСТАРЕЛ (07.11.2026): картинки перерисованы в стиле «манга» — см. `manga-style.md`. Этот промпт давал глянцевый «ИИ-стиль», его не использовать.

# Промпт перерисовки иллюстраций в палитре логотипа

Так перерисованы все картинки интерфейса в `public/visuals` (лавка, ателье, сцена команды, сундуки, конверты, шкатулка, итоги боя, сторис, сцены «vs», проводница) под логотип `visuals/logo.webp`.
Не перерисовывались: рубашки по редкостям `back-*`, следы атак `attack-*` и атласы рамок `frames-*` — у них свои цвета и маски.

Как запускать: исходную картинку дополнить полями до формата Codex (3:2, 2:3 или 1:1), приложить через `--image`, промпт подать в stdin (см. `card-back.md`), после генерации срезать поля обратно и привести к исходному размеру. Раскладка сохраняется — позиции товаров лавки и пьедесталов команды в CSS менять не пришлось.

```
Generate ONE image with your image generation tool, using the attached image as the source to redraw. Do nothing else: no files, no code, no shell commands.

Redraw this game illustration (<что на картинке: предметы и где они стоят>) in a NEW colour palette, keeping EXACTLY the same composition: the same objects in the same places, the same sizes and proportions, the same camera angle and perspective, the same silhouettes and outline of every object, the same amount of empty space. Someone will lay UI elements over it at fixed positions, so nothing may move. The padded empty margins around the original picture should simply be continued naturally.

New palette — the palette of the game logo (glowing lilac crystal letters with a dark indigo outline): deep indigo-violet shadows #160b2a / #240c54 / #3c0c54, royal violet #6c3c9c / #843c9c, lilac crystal #b46ce4 / #e49cfc, pale lilac highlights #fcccfc / #fce4fc, small soft pink glints #ff9ce8, and only thin touches of warm gold for metal trims. Replace every burgundy, crimson, wine and rose-pink surface with violet, indigo or lilac. Gems and glass become lilac crystal. Sakura blossoms may stay pale pink-lilac.
Same art style and quality as the source: polished anime mobile-game illustration, soft glow, clean shapes. No text, no letters, no logos, no watermark.
```

Для картинок с прозрачным фоном (сундуки, конверты, проводница, медальон, рамка сторис) в конец добавить:

```
\nThe background must be FULLY TRANSPARENT (PNG with alpha), exactly like the source: only the object itself, no backdrop, no floor, no shadow plate.
```
