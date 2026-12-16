# Движение: живые картинки и покадровые эффекты боя

С 10.11.2026 в игре есть движение, снятое генератором видео (триал Higgsfield, модель Seedance 2.0 Mini): ролики-петли
поверх картинок (острова арены, обложки баннеров, итог боя), моргание и речь проводницы, ролик приветствия бота и покадровый
разлёт при попадании обычной атаки. Картинки по-прежнему рисует Codex (`manga-style.md`) — ролик делается ИЗ готовой
картинки игры и не заменяет её.

## Главное правило: картинка стоит, движется только движение

Генератор сам покачивает всё подряд: ветки, цветы, дома «дышат» на 1–3 точки, цвета уходят в жёлтый, скринтон на воде и
небе пропадает. На телефоне это читается как тряска («тряска на видео с островами мне не нравится», 10.11.2026). Поэтому
ролик в игре — это сама картинка плюс слой движения (`tools/motion-loop.py`):

1. кадры ролика совмещаются с картинкой (ролик вписывает её по ширине и чуть растягивает по высоте), цвета подгоняются;
2. **быстрое** — лепестки, дождь, снег, блики, моргание: кадр минус его же медиана по времени за ±6 кадров. Медленное
   смещение рисунка в эту разницу не попадает — медиана идёт за ним следом. Что дёргается на одном месте постоянно
   (трепет листьев пальм) — гасится: лепесток пролетает точку раз-другой за ролик, а лист дёргается всё время;
3. **медленное и крупное** — свет фонарей, северное сияние, дымка: сильно размытый кадр минус сильно размытая медиана
   всего ролика. Размытие в 9 точек не пропускает сдвиги контуров, только свет и цвет;
4. **зоны** — места, где ролик идёт как есть: вода (волны катятся, отражения дрожат) и персонаж (машет рукой).
   Многоугольники размечены по картинкам вручную — `tools/prompts/motion-zones.json`. Автоматически воду найти не
   вышло (цвет + подвижность ловили небо у пальм и пропускали настоящую воду). В зоне мелкие детали (скринтон, тушь)
   возвращаются из картинки там, где кадр на неё похож;
5. петля: генератор НЕ сводит последний кадр с первым, даже если дать одну картинку началом и концом. Замыкается
   наплывом 14 кадров; у персонажа наплыв двоит руку — там `--bestloop`: ищется пара почти одинаковых кадров в начале
   и конце, ролик режется по ним.

Проверка, что ничего не дрожит: срез «строка кадра по времени» — у неподвижного ровные вертикальные полосы.

Ещё три вещи, на которые указал игрок (10.11.2026):

- **кадры-повторы.** Генератор раз в 16–28 кадров выдаёт почти тот же кадр, и движение на этом месте замирает на долю
  секунды («дождь стопается»). `motion-loop.py` такие кадры выкидывает (соседние отличаются меньше чем на 40% от обычного),
  а частоту кадров ролика снижает во столько же раз (обычно выходит 18–23 к/с) — скорость движения остаётся прежней;
- **нарисованный дождь.** Если на самой картинке нарисованы струи дождя, они стоят на месте, и рядом с летящими из ролика
  кажется, что дождь замер. Для такой картинки — `--derain`: вытянутые светлые штрихи стираются с картинки-основы
  (обложка `csm`). То же касается любых нарисованных «летящих» частиц;
- **наезд камеры.** Картинка острова и обложка баннера раньше медленно наезжали (CSS). На ролике это рывки: видео браузер
  двигает по целым точкам. У картинки с роликом наезда нет (fx.css), движение даёт сам ролик.

Что ещё проверено пробами:

- 480p хватает (5 с — 2,5 кредита, 4 с 1:1 — 2). Для слоя движения увеличение не нужно; для зон с персонажем крупным
  планом (ролик бота) — Topaz Video ×2 (`iris-3`), ~20 с на ролик.
- Заявки принимаются пачкой до шести; больше шести одновременно — отказ `rate_limit_reached`, ждать, пока досчитаются.
- Готовые спрайт-листы (AutoSprite) на этом аккаунте не собирались ни разу.

## Заявки

Общий текст (меняется только строка о движении):

```
Locked-off static camera: no camera movement, no zoom, no pan. A colored manga illustration with black ink outlines and
screentone shading - keep the exact drawing style, line art, colors and composition unchanged for the whole clip. Only
gentle ambient motion: <ЧТО ДВИЖЕТСЯ>. Nothing new appears, nothing disappears. Seamless loop: the final frame is
identical to the first frame.
```

`seedance_2_0_mini`, 5 с, 480p, 16:9, без звука, `start_image` = `end_image` = картинка. У обложек баннеров перед строкой
о движении — `The card pack in the foreground stays perfectly still.`

| Картинка | Что движется |
|---|---|
| острова: rookie | the sea glitters and tiny waves move softly, the sun's reflection shimmers on the water, pink petals drift slowly down from the blossoming branch, the paper lanterns glow with a soft flicker, clouds drift very slowly |
| beach | small waves roll softly onto the sand and slide back, sunlight glitters on the sea, clouds drift very slowly |
| sakura | pink cherry blossom petals fall slowly through the air, the small waterfall and the stream flow steadily, the lanterns glow with a soft flicker |
| neon | the reflections of the city lights shimmer and ripple on the dark water, windows and neon signs twinkle softly, the lanterns glow with a soft flicker |
| oasis | the turquoise water of the oasis ripples gently and glitters in the low sun, clouds drift very slowly |
| ice | the green aurora slowly waves and shimmers across the night sky, stars twinkle, a few light snowflakes drift down |
| sky | the waterfalls pour down steadily, the white clouds drift very slowly, the sun glints softly |
| olympus | the distant waterfall flows steadily, the sea glitters under the low sun, a few rose petals drift slowly |
| баннеры: aot | a few cherry petals fall slowly, warm lights in the town windows flicker softly, the low sun glows |
| bleach | light mist drifts slowly over the ground, reflections on the wet pavement shimmer, a few petals fall slowly |
| csm | rain falls steadily, raindrops ripple in the puddles, reflections on the wet street shimmer, lit windows flicker softly |
| ft | the lights of the castle town twinkle softly, their reflections shimmer on the water under the bridge, a few petals fall slowly |
| jjk | the stone lantern glows with a soft flicker, thin mist drifts slowly, reflections on the wet stone shimmer, a few petals fall slowly |
| kny | the lanterns glow with a soft flicker, a few petals fall slowly, small fireflies drift among the trees |
| naruto | maple leaves fall slowly, the low sun glows, warm lights in the village windows flicker softly |
| onepiece | the dark sea waves roll gently, the moonlight glitters on the water, a few petals fall slowly |
| opm | the low sun glows and its rays shimmer softly, the city lights twinkle, a few petals fall slowly |
| std | a few cherry petals fall slowly, small sparkles glint on the foil pack, soft light shimmers across the silk |
| sxf | the street lamp glows with a soft flicker, reflections shimmer on the wet pavement, a few petals fall slowly |

Не просить «sway», «tremble», «bob» — качание веток и травы всё равно гасится, а в зонах даёт дрожь.

Итог боя и приветствие бота — про персонажа:

- `result-victory`: `The woman gently waves her raised hand, blinks and keeps smiling; the stage spotlights shimmer softly.`
- `result-defeat`: `The woman keeps the same pose: she blinks slowly two times and sighs softly once; the stage spotlight shimmers softly. Nothing else moves.`
- `tg-welcome`: `The woman on the left gently waves her raised hand, blinks and keeps smiling; her long hair sways slightly. The logo, the text and the cards on the right stay perfectly still and unchanged.`

## Сборка

```
# остров, вода в зоне (кадры после Topaz x2 — необязательно)
python tools/motion-loop.py --still public/islands/beach.webp --clip beach.mp4 --zones tools/prompts/motion-zones.json --zone island-beach --out public/islands/beach.mp4 --crf 26
# обложка баннера: зон нет, только слой движения
python tools/motion-loop.py --still public/banners/csm.webp --clip csm.mp4 --derain --out public/banners/csm.mp4
# итог боя: персонаж в зоне, петля по лучшей паре кадров
python tools/motion-loop.py --still public/visuals/result-victory.webp --clip victory.mp4 --zones tools/prompts/motion-zones.json --zone result-victory --bestloop --crf 25 --out public/visuals/result-victory.mp4
# ролик бота: 1280x720, кадры после Topaz; тот же ролик кладётся на русскую и английскую картинку
python tools/motion-loop.py --still public/visuals/tg-welcome.jpg --clip bot.mp4 --frames tz --zones tools/prompts/motion-zones.json --zone tg-welcome --size 1280x720 --bestloop --crf 23 --out public/visuals/tg-welcome.mp4
```

Topaz Video (свой ffmpeg, кадры PNG на входе и на выходе — у него нет libx264):

```
ffmpeg -i clip.mp4 in/%04d.png
set TVAI_MODEL_DIR=C:/ProgramData/Topaz Labs LLC/Topaz Video/models   (и TVAI_MODEL_DATA_DIR туда же)
"C:/Program Files/Topaz Labs LLC/Topaz Video/ffmpeg.exe" -framerate 24 -i in/%04d.png -vf "format=rgb48le,tvai_up=model=iris-3:scale=2:estimate=8" tz/%04d.png
```

Вес: острова 0,3–0,6 МБ, обложки 0,25–0,5 МБ, итог боя 0,5 МБ, ролик бота 1,3 МБ. Сменил картинку — ролик пересобрать
(он собран поверх неё) и поднять `?v=` в `data-loop` (app.js); пока не пересобран — убрать имя из `LOOP_ISLANDS` /
`LOOP_BANNERS` в `public/fx.js`. В игре ролики показывает `liveLoops` (fx.js).

## Моргание проводницы

Картинки `visuals/mascot-thinking|welcome|empty|offline.webp` — анимированные WebP: первый кадр — сама картинка (3,6 с),
дальше 10–17 кадров моргания по 42 мс. Двигаются только глаза (тот же слой «быстрого», вырезанный по окну глаз).

```
python tools/mascot-blink.py prep thinking field.png          # картинка на сером поле 768x768 — в генератор
python tools/mascot-blink.py thinking clip.mp4                # пишет mascot-thinking.webp и уменьшенную копию в sm/
```

Заявка: 4 с, 480p, 1:1, `start_image` = `end_image` = поле; текст: `She stays perfectly still and only blinks naturally
two times, closing her eyes fully each time. No other movement at all: no head movement, no hair movement, no body
movement, no hand movement.` Уменьшенные копии `visuals/sm/` для этих поз пишет этот же скрипт — `tools/thumbs.py`
сделал бы из анимированной картинки неподвижную.

## Говорящая проводница (обучение и подсказки)

С 10.11.2026 проводница в облачке обучения и подсказок говорит: у поз «думает» (`thinking`) и «радуется» (`happy`)
на каждую новую реплику один раз проходит речь — 2,1 и 3,1 с. Из ролика берётся только рот, всё остальное — сама
картинка (лицо, глаза, моргание `mascot-thinking.webp` идёт и во время речи). Поза «привет» (`welcome`, первый шаг
обучения) молчит — ролика для неё нет.

В игре это не анимированная картинка, а лента кадров рта `visuals/mascot-<поза>-talk.webp` в окне поверх картинки
(`talkHtml` / `talkTo` в tutorial.js, `.m-talk` в visuals.css): лента едет ступеньками (`transform` + `steps()`), это
делает видеочип. Первая сборка — анимированный WebP всей проводницы — перерисовывала облачко на каждом кадре: ×4 CPU
главный поток 50 → 190 мс/с, стили 15 → 60; лента — посреди речи столько же, сколько без неё (58–67 против 61–67 мс/с).

```
python tools/mascot-talk.py prep thinking field.png       # бюст крупно (лицо крупнее — рот у генератора точнее) на сером поле 768
python tools/mascot-talk.py thinking clip.mp4             # пишет public/visuals/mascot-thinking-talk.webp и строку для TALK
```

Заявка (2,5 кредита каждая): Seedance 2.0 Mini, 5 с, 480p, 1:1, без звука, `start_image` = `end_image` = поле.
- `thinking`: `A hand-drawn manga illustration of a woman comes to life very subtly. She is talking to the viewer in a
  calm, friendly way: her lips move naturally as she says a short sentence, then she closes her mouth back into the
  same soft smile. She blinks once, naturally. Her head stays almost still, with only tiny natural movement. Her finger
  stays at her chin; her hair, earrings and kimono do not move. Static locked-off camera: no zoom, no pan, no camera
  shake. Keep the original drawing exactly: the same ink line art, screentone and flat colors. No glow, no lens flares,
  no sparkles, no new objects, no text.`
- `happy`: то же, но `She is talking cheerfully to the viewer with her eyes closed in a happy smile: her mouth moves
  naturally as she says a short sentence with a soft giggle, then she ends with the same open happy smile. Her eyes stay
  closed the whole time.` и `Her hands and the flower do not move`.

Что вышло у генератора и что с этим делает сборка (`tools/mascot-talk.py`, по шагам — в его описании): 8 кадров-повторов
на ролик (выкидываются); голова гуляет до 8–13 px и 2–3° (каждый кадр выравнивается по лицу без рта, глаз и волос);
рот открывается за один кадр (промежуточные кадры по оптическому потоку — 48 в секунду); у «радуется» на картинке рот
открыт — «картинка + разница с первым кадром» оставляла контур открытого рта поверх закрытого, поэтому в окне — сами
пиксели ролика, подогнанные к рту и к тону кожи картинки; посреди речи пауза с закрытым ртом 1,4 с — укорочена до 0,4.
Окна рта, глаз и лица для поз — `POSES` в скрипте (новую позу размечать по `--map`).

## Покадровый эффект боя (в игре не используется)

Пробовали 10.11.2026: разлёт при попадании листом из 12 кадров. Картинка богаче (стайка бабочек, россыпь поцелуев), но
12 кадров за полсекунды рядом с плавными анимациями боя читаются как просадка кадров — убрано, разлёт снова обычными
спрайтами (`miniBurst` в battle-fx.js). Способ оставлен на случай, если понадобится длинная (от 24 кадров в секунду) вставка.

Заявка: 4 с, 480p, 1:1, без звука. `start_image` — спрайт по центру чистого зелёного поля 1024×1024 (`#00FF00`, спрайт
занимает около половины ширины), `end_image` — пустое зелёное поле. Текст:

```
2D hand-drawn anime effect animation on a solid flat pure green chroma-key background. Static camera. <ЧТО ПРОИСХОДИТ>,
then bursts outward into <ВО ЧТО РАССЫПАЕТСЯ> that fly apart in all directions, shrink and vanish completely, leaving
only the empty green background. Flat cel-shaded manga colors with crisp black ink outlines: no glow, no bloom, no lens
flare, no light rays, no soft blur, no gradients, no 3D shading. The background stays perfectly flat pure green the
whole time: no shadows, no floor.
```

| Удар | Что происходит | Во что рассыпается |
|---|---|---|
| Элегантная (бабочка) | The golden butterfly flaps its wings twice in place | many tiny golden butterflies and small four-point sparkle stars |
| Дерзкая (поцелуй) | The crimson kiss mark squashes and pops forward once like a quick smack | many small crimson kiss marks, rose petals and short ink strokes |
| Милая (сердце) | The pink heart with lilac ribbons pulses once | many small pink hearts and small four-point sparkle stars |

Лист кадров: `python tools/fx-sheet.py clip.mp4 - list` — доля эффекта по кадрам и лист-превью (первую секунду спрайт
просто стоит). Потом 12 кадров: пять подряд с начала разлёта и дальше всё реже, до почти пустого кадра:

```
python tools/fx-sheet.py bfly.mp4 public/visuals/burst-elegant.webp 27,28,29,30,31,33,35,38,42,47,53,60
python tools/fx-sheet.py kiss.mp4 public/visuals/burst-bold.webp    28,29,30,31,32,34,36,39,43,48,54,61
python tools/fx-sheet.py heart.mp4 public/visuals/burst-cute.webp   34,35,36,37,38,40,42,45,49,54,60,67
```

Кадр 256 px, сетка 4×3, webp q45 с прозрачностью q60 — 130–170 КБ на лист. Свечение и лучи генератор добавляет, даже
если запретить: слабое отбрасывается при вырезке. Большой лист нельзя вешать фоном на элемент размером с лист на экране
(слой на 6–10 млн точек, отрисовка 86 мс) — рисовать в холст один раз и сдвигать.
