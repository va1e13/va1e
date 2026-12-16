# Новые обложки карт на картинках бота (20.11.2026)

Хозяин игры: «добавь текущим картинкам проводницы в руки новые обложки карт», «и не только в руки везде где они фигурируют»; про приглашение — «сюда давай добавим новые значки билетов наши которые уже стоят в игре», «а не карты». (До этого перерисовка картинок бота целиком в стиле новой заставки была откачена его словом «откати новые картинки оставь как были» — здесь меняются только карты и билеты.)

Правками Nano Banana Pro (higgsfield.ai, Unlimited, 2K, 16:9) изменены четыре чистых арта, остальное на них прежнее:

| Арт | Что поменялось | Картинки бота |
| --- | --- | --- |
| `promo/telegram/welcome-art.jpg` (1280×720) | карта в руке, две летящие и веер из пяти внизу справа — обложки версов | `tg-welcome(-en).jpg`, `bot-description.png` |
| `promo/telegram/invite-art.jpg` | веер золотых билетов → веер наших билетов баннера (`icons/ticket-verse.webp`, розовый с сердцем) | `bot/ref-invite(-en).jpg` |
| `visuals/bot/trade.jpg` | две карты в руках — Ван-Пис и Наруто | `bot/cmd-terms(-en).jpg`, `bot/remind-trade|duel(-en).jpg` |
| `visuals/bot/idle.jpg` | три карты на полу — Ван-Пис, Наруто, Ванпанчмен | `bot/remind-idle(-en).jpg` |

Образцы: 1 — сам арт, 2 — лист восьми эпических рубашек версов из игры (`back-<верс>-epic.webp`: Ван-Пис, Наруто, Блич, Магическая битва, Клинок, Атака титанов, Ванпанчмен, Хвост Феи; «Пилу» не давать — фильтр) или значок билета на тёмном фоне. Заявка:

```
Edit reference image 1. Keep everything exactly as it is: the woman, her face, expression, pose, hands, hair and kimono, the background, the colors, the art style and the composition. <что меняется> Each card back is a violet duotone picture in a thin violet frame with a small handwritten sign, exactly as in reference 2; keep each card in the same place, size and angle, drawn in the same flat manga style as the rest of the picture. No new text, no watermark.
```

Билеты: `Change only the fan in her hand: each golden ticket becomes exactly the ticket from reference 2 - a pink ticket with a golden border, wavy notched ends and a big pink heart in the middle. She holds a fan of eight of these pink heart tickets in exactly the same place, size and shape as the golden fan, gripped by the same hand at the bottom ... Nothing else is added anywhere in the picture.`

Грабли: «веер из восьми карт с восемью рубашками» — генератор оставил в руке три карты, а остальные пять положил отдельным рядом внизу, как наклейки. Обмен — первый прогон снят фильтром («something went wrong», статус nsfw), второй прошёл. Логотип приветствия после правки вклеен с прежнего арта (сдвиг 1,5 px, мягкая маска). Генерации и прежние арты — `E:\uwu-trial\scenes\bot-cards` (`raw/`, `old/`).

Сборка — прежним `make.py` (только картинки с картами: `scratchpad/run_make_cards.py`); письмо, сундук, пост канала и аватарки не менялись. Версии адресов подняты: `WELCOME_IMAGE` ?v=4 / en ?v=2, `cmd-terms` ?v=2, `PHOTO_VER` 4, `INVITE_IMAGE` ?v=3.

## Ролик приветствия

Бот шлёт на /start сначала ролик `tg-welcome(-en).mp4`, а в нём движется вся левая половина кадра (зона `tg-welcome` в motion-zones.json) — поэтому пересобран по новой `tg-welcome.jpg` (хозяин игры: «Да, пересобери»). Ролик генератора — Seedance 2.5 на higgsfield.ai (страница video, Unlimited, 16:9, 720p, 6 с; картинка — первым кадром: меню плитки образца → «Start Frame»), заявка — строка `tg-welcome` из motion.md плюс «The playing cards she holds stay in her hand and keep their pictures… The camera does not move. No new objects appear.» Дальше как в motion.md: кадры → Topaz iris-3 ×2 → `motion-loop.py --zone tg-welcome --size 1280x720 --bestloop --crf 23` на русскую и английскую картинку (один ролик генератора на обе). Петля 5,7 с, 1,2 МБ. `WELCOME_VIDEO` ?v=2. На странице видео в поле заявки после Range+paste текст дописывается — сначала настоящие Ctrl+A и Backspace.
