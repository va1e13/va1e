# Живые стикеры-эмоции в бою

15.11.2026, хозяин игры: «анимации стикеров в бою ... в килинге 4.0». Эмоция всплывает живой: `public/visuals/emotes/anim/<id>.avif` (app.js: `emoShow`, `emoAnimLoad`; battle.css: `.emo-pop.live`). Статичный стикер остаётся в лотке и запасным.

## Как снято

- Kling 4.0 через MCP, `image-to-video`, `start_image` — сам стикер на ровном зелёном #00FF00 1024×1024 (стикер ×3 в рамке 768), 1:1, 720p, 3 с (6,75 кредита).
- В игру — `python tools/emote-anim.py --clip РОЛИК.mp4 --id <эмоция> --sec 2.6`: ключ по зелёному, кадр на место статичного стикера, тень запечена, анимированный AVIF с прозрачностью (~150–230 КБ; анимированный WebP того же вида — 1,2 МБ); с 15.11 — в 1,5 раза быстрее (ниже, «Скорость и голос»).

## Уроки

1. «Повторяй движение в ровном ритме» — подскоки на месте: «дизлайк, клоуна и лайк ... поживее, а не просто попрыгун». Нужна сыгранная сценка: что делает лицо, руки, голова, волосы.
2. «Как в рисованном аниме» — Kling держит каждый рисунок 2–3 кадра, как аниме «через два»: «ты генишь со стоп-кадрами опять, делай как острова, чтоб плавно». В заявке — движение в каждом кадре («like smooth digital animation; no held drawings, no animating on twos or threes»), и всё равно дубли проверять: мелкое движение («обида») Kling «держит» чаще.
3. Ровность хода проверять до показа — у Claude `E:\uwu-trial\scenes\emo\cadence.py`: доля стоящих шагов (шаг меньше четверти соседних при движении рядом) — в игру только до ~8%.
4. Reference-to-video стикерам не помог (у «обиды» те же повторы) и не держит первый кадр.
5. Анимированный AVIF Safari умеет с iOS 16 (на больших файлах жалуются на скорость); не открылся — браузер покажет статичный стикер.

## Повторы кадров — SVFI

Ровным из Kling выходит примерно один дубль из пяти, поэтому повторы дорисовываются: хозяин игры — «можешь через свфи дорисовать». SVFI (Steam, `D:\SteamLibrary\steamapps\common\SVFI`, без окна — `one_line_shot_args.exe --input <ролик> --task-id <id> --config <копия SVFI.ini> --force-args input_fps=24 target_fps=24 rife_exp=1 remove_dup_mode=4 is_save_audio=false`; у Claude — `E:\uwu-trial\scenes\emo\svfi_run.py`). Режимы `remove_dup_mode` по имени в выходном файле: 1 TRUMOTION, 2 SINGLE, 3 D2, 4 D3, 5 RESAMPLE; при той же частоте кадров повторы «через два» и «через три» убирает только D3 (у «смеха» 52% стоящих шагов → 2%). **В журнале SVFI: «коммерческое использование вывода SVFI строго запрещено» (EULA Community)** — хозяин игры знает и выбрал SVFI сам. Запасной путь без лицензий — `tools/emote-anim.py --even` (промежуточные кадры по оптическому потоку на вырезанной фигуре; на резких движениях кисточки и волосы слегка двоятся).

Сыгранные паузы («держит позу» до 9 кадров) `emote-anim.py` сокращает до 3 кадров (`--maxhold`), иначе на 2,5 с стикера они читаются как стоп.

Дубли в игре (ролики у Claude, `E:\uwu-trial\scenes\emo\clips`): привет — live-hi-b, восторг — live-wow-b, класс — sm-thumb-b, поцелуй — live-kiss-a, слёзы — sm-cry-2, обида — live-angry-b, шок — live-shock-b, клоун — voice-clown-1, дизлайк — voice-dislike-2, смех — live-laugh-a; все через SVFI D3.

## Скорость и голос

Хозяин игры: «можно покороче анимации сделать, ускорить например, и озвучка чтоб попадала под анимацию». Стикер идёт в 1,5 раза быстрее: те же 2,6 с ролика показываются по 36 к/с — 1,72 с вместо 2,58 (`--speed 1.5`, по умолчанию; у дизлайка 1,64 с). В конце 0,4 с последнего кадра и один проход (`--tail 0.4 --loop 1`): стикер стоит на последней позе, пока уходит. На экране живой стикер 2,1 с (`.emo-pop.live`, уход начинается, когда он доиграл), статичный — по-прежнему 2,5 с. Чтобы ролик каждый раз шёл с первого кадра, app.js держит файл целиком (Blob) и на каждый показ даёт свой адрес `blob:`; стикер появляется, когда готов первый кадр, и от этого момента отсчитывается голос.

Голос вступает на действие стикера (`EMO_VOICE_AT` в app.js, `snd.emote(id, delay)` в sound.js; меньше нуля — голос с этого места файла). Новый стикер на том же месте снимает голос прежнего, если тот ещё не вступил.

| Эмоция | Голос | Действие в стикере | Голос вступает |
| --- | --- | --- | --- |
| привет | смешок | машет рукой с 0,12 с | через 0,1 с |
| смех | хохот | запрокинула голову, рот шире всего 0,33–0,5 с — на них два громких «ха» | сразу |
| восторг | «вау» | глаза растут, с 0,7 с качается — «вау» громче всего на 0,7 с | сразу |
| класс | «м-хм» | палец вверх к зрителю 0,2–0,4 с | через 0,1 с |
| поцелуй | чмок | сердечко вылетает и растёт с 0,45 с — чмок на 0,5 с | через 0,14 с |
| слёзы | всхлип | лицо сморщилось, с 0,58 с рыдает | через 0,3 с |
| обида | «хмф» | резкий поворот головы, волосы хлещут — 0,7 с | через 0,56 с |
| шок | «э?!» | отпрянула, волосы дыбом 0,25–0,5 с | сразу |
| клоун | хихиканье | тычет пальцем, с 0,14 с хихикает — плечи и голова подпрыгивают (0,17, 0,28, 0,39, 0,53, 0,67 с) | сразу, с 0,65 с файла: смешки на 0,17, 0,34, 0,53 с (в начале файла тихий вдох) |
| дизлайк | «бу-у» | с 0,08 с тянется вперёд с пальцем вниз, с 0,17 с губы трубочкой почти до конца | сразу |

Клоуна и дизлайка («дизлайк и клоун чуть не попадает, мб взять другие анимации») пересняли под голос: у прежних дублей клоун сначала хохотал с открытым ртом и потом тыкал пальцем, а в голосе — тихий вдох и четыре коротких смешка; дизлайк отворачивался и только потом опускал палец, а «бу-у» — один долгий звук. Сдвигом голоса это не совпадало. Заявки — `VOICE` в `emo/prompts.py` («snickers in four quick little giggles, her shoulders and head bounce up with each giggle»; «boos with her lips pushed forward into a small round pout that stays rounded for a long time»), по три дубля, взяты самые ровные (13% повторов до SVFI, у остальных 35–66%). Сдвиг голоса для ритмичных звуков подсказывает `emo/xcorr.py` (всплески голоса против всплесков движения), решает глаз.

Подобрано по кадрам и громкости голоса: у Claude `E:\uwu-trial\scenes\emo\sync.py` (кадры через два с временем, движение фигуры и голос на выбранной задержке), проверка в игре — `E:\uwu-trial\scenes\emosync_ui.py` (живой ли стикер, сколько на экране, через сколько вступает голос). Посмотреть в игре: `?scene=emotes` — стикеры по очереди, свой и соперника, с голосом (нужно одно нажатие — включить звук). Сменил ролик или голос — перемерь и поправь `EMO_VOICE_AT`.

## Заявка (пример — «класс»)

```
A cute chibi sticker animation on a flat solid pure green background. The girl gives the viewer an energetic, confident thumbs up: she leans in toward the viewer, her wink squeezes tighter and her grin widens, her thumbs-up hand pushes toward the viewer with a little twist of the wrist, she tilts her head to the side with a playful nod, then eases back into the starting pose. Her long hair swings with the movement and the golden tassels swing. She keeps moving the whole time. Everything else stays exactly as drawn: the same character, the same proportions, the same crisp black ink outlines and flat cel colors. The background stays perfectly uniform pure green (#00FF00) the whole time: no shadow, no glow, no gradient, no particles, no extra objects. The character stays in place at the same size and never leaves the frame; the camera does not move. One lively expressive moment with clear facial expression, not a repeated bounce in place; it ends in the same pose as it started. Fluid motion at the full frame rate: she moves a little in every single frame, like smooth digital animation; no held drawings, no animating on twos or threes, no freeze frames, no stutter, no duplicated frames, no morphing, no text.
```

У остальных та же рамка, своя сценка — `emo/prompts.py` у Claude (`LIVE`).
