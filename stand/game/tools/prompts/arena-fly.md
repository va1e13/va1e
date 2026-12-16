# Перелёт между аренами (сцена «Новый остров»)

15.11.2026, хозяин игры: «переходы между аренами» — в сцене нового острова сначала идёт ролик: камера взлетает с арены прежнего острова и опускается на арену нового (`islandArrive` в `public/fx.js`, ролики `public/battle/fly/<id нового острова>.mp4`).

## Как снято

- Kling 4.0 через MCP Higgsfield, `mode: image-to-video`, `start_image` — картинка арены прежнего острова, `end_image` — нового; 9:16, 720p, 5 с (11,25 кредита). Картинки арен 9:16 (1080×1920) — середина `public/battle/<id>.webp`.
- В игру — через SVFI и `tools/arena-fly.py` (ниже, «Сжатие и плавность»). Скрипт печатает, с какой секунды в кадре уже новая арена; в `FLY_AT` (fx.js) ставится на ~0,35 с раньше — подписи выходят, пока камера садится.

## Сжатие и плавность

Первая сборка (CRF 29, 576 px, 24 к/с, 0,8–2 МБ) — хозяин игры: «перелёты между аренами тоже очень сильно сжаты» (и про заставки боссов: «в плохом качестве и не плавный, не сжимай так сильно и прогони через свфи»). Теперь исходник Kling (720×1280, 24 к/с) идёт через SVFI — повторы кадров убираются (D3), движение дорисовывается ×8 до 192 к/с, без поиска смены сцены (`input_fps=24 target_fps=192 rife_exp=8 remove_dup_mode=4 is_no_scdet=true`; у Claude — `E:\uwu-trial\scenes\hq\svfi_batch.py`), потом `python tools/arena-fly.py --clip <выход SVFI>.mov --out public/battle/fly/<id>.mp4 --crf 20 --fps 60 --width 720`: 60 к/с (ровно на экранах 60 и 120 Гц), CRF 20, исходные 720 px; 3,6–7 МБ на ролик (сакура с лепестками — 7). CRF 20 на вырезках 1:1 почти не отличить от исходника Kling, при старом CRF 28–29 пропадал растр и шли пятна; CRF 18 — ещё +35% к весу при едва заметной разнице. Ролик в игре — `?v=2`. Ровность после SVFI проверять по потоку, а не по разнице точек: у дорисованных кадров «пульсирует» резкость, а не движение (`flowcheck.py`, `cumflow.py` у Claude).

## Что не сработало

1. Обычные облака между аренами — «делай переход по стилю: сначала пургу, потом песчаную бурю, под стиль острова». Завеса — стихия самих островов.
2. Лепестки сакуры вихрем — «сакура не очень красиво крутится, иишно выглядит». Слова «no vortex, no spiral» убрали вихрь, но середина ролика стала сплошной розовой стеной лепестков, за которой сцена меняется рывком.
3. Seedance 2.5 (сайт, безлимит) на ту же задачу — белые полосы ветра и наплыв одной арены на другую: «сиданс сакуру хуже сделал, попробуй ещё раз килингом с норм промтом».
4. Сработало: камера идёт через то, что у двух арен общее (ночное небо у сакуры и льда, закатное море у новичков и пляжа), лепестков немного, сцена всегда видна сквозь них. Все семь роликов идут ровно: в каждом кадре движение, повторов нет (проверка — `cadence.py` у Claude).

## Заявки, которые в игре

### rookie → beach (`rookie-beach-sea`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the stone terrace by the pavilion at sunset. A warm breeze shakes the cherry branch, and a few dozen pink petals drift past the camera toward the sea. The camera rises smoothly over the pavilion roof and glides forward over the glittering sunset sea, the petals floating down onto the waves. Ahead a tropical beach with palm trees, white surf and a small island comes closer; the camera descends onto the sand and settles exactly on the last frame. The petals stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of petals, no vortex, no spiral, no tunnel, no portal, no cross-dissolve, no double exposure, no flash, no people, no text.
```

### sakura → ice (`sakura-ice-tilt`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the moonlit shrine courtyard. A gentle breeze shakes the cherry tree, and a few dozen pink petals float up and drift slowly past the camera. The camera smoothly tilts up from the shrine into the starry night sky, following the drifting petals. In the sky the petals slowly turn white and become soft snowflakes, and green-blue aurora ribbons fade in across the sky. Then the camera smoothly tilts back down through the gently falling snow and comes to rest on the frozen lake with the ice palace, exactly as in the last frame. The petals and snowflakes stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of petals, no vortex, no spiral, no tunnel, no portal, no cross-dissolve, no double exposure, no flash, no people, no text.
```

Остальные пять перелётов (пляж → неон, неон → сакура, лёд → оазис, оазис → небесный, небесный → Олимп) — по общей заявке со своей стихией у каждой пары:

```
One smooth continuous camera move with no cuts: the camera lifts off from the first scene and rises; <стихия прежнего острова> sweeps in and thickens until it fills the whole frame; the camera glides forward through it; midway it gradually turns into <стихия нового> while the light changes from the first scene's light to the second scene's light; then it thins out and parts, the camera descends out of it onto the second scene and settles exactly on the last frame. A journey from one island to the next through the elements of both islands. The whole clip keeps the same hand-drawn colored manga look: crisp black ink outlines, flat cel colors, halftone screentone dots. Smooth even natural motion in every single frame, steady speed that eases in at the start and eases out at the end. No freeze frames, no stutter, no duplicated frames, no flicker, no cross-dissolve, no morphing objects. No people, no characters, no text, no letters, no logos.
```

- beach → neon: warm sea spray and sunset mist → night rain glowing with pink and cyan neon light, streaks of city glow in the wet air
- neon → sakura: night rain glowing with pink and cyan neon light → a dense storm of pale pink cherry blossom petals in the moonlight
- ice → oasis: a howling blizzard of white snow and ice crystals → a golden desert sandstorm of swirling sand and dust
- oasis → sky: a golden desert sandstorm of swirling sand and dust → bright soft white clouds in a clear blue sky
- sky → olympus: bright soft white clouds → a warm golden haze of sunset light full of drifting red rose petals and laurel leaves

## Перелёты на острова 9–13 (26–27.11.2026)

Хозяин игры: «и анимацию для островов сделай и переходы между островами которых не хватает». Пять перелётов: Олимп → Инферно,
Инферно → Атлантида, Атлантида → Драконий пик, Драконий пик → Зазеркалье, Зазеркалье → Звёздный трон — Kling 4.0 за кредиты
(его выбор; безлимита у Kling на сайте нет), `image-to-video`, первый кадр — середина 9:16 арены прежнего острова, последний —
нового, 720p, 5 с. Дальше как у прежних: SVFI ×8 → `tools/arena-fly.py --crf 20 --fps 60 --width 720`; ровность по потоку
(`hq/flowcheck.py`) — 0–3 стоящих шага из 300, как у принятых перелётов. Заявки — `E:/uwu-trial/scenes/live913/prompts.py`.
Каждый перелёт смотрели две независимые проверки по кадрам (первая нашла шесть блокеров, вторая подтвердила исправления).

| Перелёт | Дубль в игре | SVFI | `FLY_AT` |
| --- | --- | --- | --- |
| Олимп → Инферно | третий: камера взлетает над колоннадой, летит над закатным морем к вулканической земле | без удаления повторов | 2,65 |
| Инферно → Атлантида | первый, по общей заявке: дым → пар → вода | D3 (у дубля 22 стоящих кадра из 120) | 3,15 |
| Атлантида → Драконий пик | второй: камера всплывает к поверхности и летит над морем к святилищу | D3 | 2,45 |
| Драконий пик → Зазеркалье | второй: вверх в закатное небо, оно лиловеет, редкие листья и осколки, вниз к замку | без удаления повторов | 2,25 |
| Зазеркалье → Звёздный трон | третий: вверх мимо зеркал сквозь отдельные облака тушью в звёздную ночь, к дворцу | без удаления повторов | 3,45 |

Что забраковано: стена кленовых листьев (Драконий пик → Зазеркалье) и кадр целиком из пузырей (Атлантида → Драконий пик) —
как «сплошная розовая стена лепестков» сакуры 15.11; колоннада Олимпа просвечивала сквозь храм Инферно (наплыв арены на арену)
и рой лепестков из кольца облаков; Зазеркалье → трон — не перелёт, а шторка из облаков без туши между двумя стоящими кадрами.
У третьего дубля Олимп → Инферно колоннада полторы секунды обрамляет храм, как ворота (проверка — «на вкус хозяина игры»).
SVFI с удалением повторов (D3) на шахматном полу Зазеркалья «плавил» плитки на посадке: повторов у этого дубля почти нет, и
без D3 пол чистый; там, где у Kling повторов много (Инферно → Атлантида), D3 нужен.

Первые дубли всех пяти — по общей заявке (выше, «Остальные пять перелётов»); в игре из них остался только Инферно → Атлантида.
Стихии:
- olympus → inferno: a warm golden haze of sunset light full of drifting red rose petals and laurel leaves → dark volcanic smoke and ash full of glowing orange embers, lit red from below by flowing lava
- inferno → atlantis: dark volcanic smoke full of glowing orange embers → hissing white steam that turns into clear turquoise water full of rising bubbles and shimmering shafts of sunlight
- atlantis → dragon: clear turquoise water full of rising bubbles and shimmering shafts of sunlight → warm fiery dusk air full of drifting red-orange maple leaves and glowing embers
- dragon → mirror: warm fiery dusk air full of drifting red-orange maple leaves and glowing embers → a soft lilac and pearl mist full of tiny silver sparkles and a few small floating glass shards glinting in the light
- mirror → throne: a soft lilac and pearl mist full of tiny silver sparkles → a sea of soft white clouds under a deep blue night sky full of twinkling stars

Пересняты (камера через общее у двух арен, как сакура → лёд), заявки дублей, которые в игре:

### dragon → mirror (`fly-dragon-mirror-2`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the stone courtyard of the volcano shrine at fiery dusk. A warm breeze shakes the maple trees, and a few dozen red-orange maple leaves drift past the camera. The camera rises smoothly over the courtyard into the glowing dusk sky, following the drifting leaves. High in the sky the warm orange light slowly cools into soft lilac and pearl, the leaves thin out and a few small glass shards float calmly in the air and glint. Then the camera glides down toward a calm mirror-like lake with a white palace on a small island and comes to rest on the lilac checkerboard terrace with tall mirrors and chess pieces, exactly as in the last frame. The maple leaves and glass shards stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of particles, no vortex, no spiral, no tunnel, no portal, no cross-dissolve, no double exposure, no flash, no people, no text.
```

### atlantis → dragon (`fly-atlantis-dragon-2`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the sunken marble plaza in front of the underwater palace. A few small bubbles rise past the camera. The camera rises smoothly up through the clear turquoise water toward the bright shimmering surface, following the bubbles, and breaks through the surface into the open air above a calm sea at fiery dusk. Ahead, beyond the sea, a volcano with a red pagoda stands against a huge setting sun, and a few red maple leaves drift on the warm wind. The camera glides forward and down onto the stone courtyard of the volcano shrine and comes to rest exactly on the last frame. The bubbles and maple leaves stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of particles, no vortex, no spiral, no tunnel, no portal, no cross-dissolve, no double exposure, no flash, no people, no text.
```

### olympus → inferno (`fly-olympus-inferno-3`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the white marble terrace of the colonnade at golden sunset. A warm breeze carries a few large red rose petals past the camera. The camera rises smoothly over the colonnade into the golden sky and flies forward; the sky slowly darkens from gold through deep red into night, the petals thin out and a few glowing orange embers drift among them. Far ahead a dark volcanic land appears under a blood-red moon, with two lava falls and a horned demon temple; the camera glides forward and down toward the temple and settles on its black tiled courtyard exactly as in the last frame. The rose petals and embers stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of particles or clouds filling the frame, no vortex, no spiral, no tunnel, no portal, no ring of clouds, no cross-dissolve, no double exposure: the first scene never shows through the second. No flash, no people, no text.
```

### mirror → throne (`fly-mirror-throne-3`)

```
One continuous cinematic shot in the same hand-drawn colored manga style as the two frames (black ink outlines, flat cel colors, halftone dots). It starts on the lilac checkerboard terrace between tall mirrors and chess pieces. A few small glass shards float past the camera and glint. The camera rises smoothly past the tall mirrors into the soft lilac sky, then climbs higher past a few separate soft clouds drawn with black ink outlines and flat cel shading; the sky slowly deepens from lilac into a deep blue night full of twinkling stars and the milky way. Ahead, above a sea of clouds, a crystal palace with a glass dome and a star throne comes into view; the camera glides forward and down onto its pale crystal floor and settles exactly on the last frame. The glass shards and clouds stay sparse and separate, floating calmly; the scene stays clearly visible behind them. Slow steady camera with soft easing, natural motion in every frame. No wall of particles or clouds filling the frame, no vortex, no spiral, no tunnel, no portal, no ring of clouds, no cross-dissolve, no double exposure: the first scene never shows through the second. No flash, no people, no text.
```
