"""Оформление бота, канала и чата UWU в Telegram: аватарки, картинка описания бота, картинка первого поста, картинки к
командам бота, к напоминаниям и приглашение друга. Собирается из картинок игры (public/visuals), чистых артов этой папки
(*-art.jpg — без подписей) и шрифтов игры (public/fonts) — тот же манга-стиль.
Запуск из корня репозитория: python promo/telegram/make.py [ru|en] [remind]  (нужны Pillow и fontTools + brotli для woff2).
Без аргумента — всё; ru — русские картинки, аватарки и пост; en — только английские копии картинок бота
(public/visuals/tg-welcome-en.jpg, bot/cmd-*-en.jpg, bot/remind-*-en.jpg, bot/ref-invite-en.jpg: английская версия игры,
09.11.2026); remind — только картинки напоминаний (bot/remind-*.jpg), остальные не трогаются."""
import os, math, io, re, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VIS = os.path.join(ROOT, 'public', 'visuals')
FONTS = os.path.join(ROOT, 'public', 'fonts')
OUT = os.path.dirname(os.path.abspath(__file__))
INK = (22, 11, 42)


def font(name, size):
    """woff2 из игры → TTF в памяти (Pillow woff2 не читает)."""
    f = TTFont(os.path.join(FONTS, name))
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def mixed(draw, xy, text, fonts, fill, stroke=0, stroke_fill=INK, anchor_center=None):
    """Текст из кириллицы и цифр/латиницы: шрифты игры разбиты на два файла по алфавитам — рисуем кусками.
    fonts = (кириллический, латинский). anchor_center — x центра строки."""
    cyr, lat = fonts
    runs, cur, kind = [], '', None
    for ch in text:
        k = 'c' if ('Ѐ' <= ch <= 'ӿ') else ('s' if ch == ' ' else 'l')
        if k == 's':
            k = kind or 'l'
        if kind is not None and k != kind:
            runs.append((kind, cur)); cur = ''
        kind = k; cur += ch
    if cur: runs.append((kind, cur))
    widths = [draw.textlength(t, font=cyr if k == 'c' else lat) for k, t in runs]
    x, y = xy
    if anchor_center is not None:
        x = anchor_center - sum(widths) / 2
    for (k, t), w in zip(runs, widths):
        draw.text((x, y), t, font=cyr if k == 'c' else lat, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill)
        x += w


def screentone(size, step=9, r=1.6, color=(255, 255, 255, 18)):
    """Растр точек, как скринтон в манге."""
    tone = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(tone)
    for yy in range(0, size[1], step):
        off = (yy // step) % 2 * step / 2
        for xx in range(0, size[0], step):
            d.ellipse((xx + off - r, yy - r, xx + off + r, yy + r), fill=color)
    return tone


def radial(size, inner, outer, cx=0.5, cy=0.45, rad=0.75):
    w, h = size
    g = Image.new('RGB', size)
    px = g.load()
    R = rad * max(w, h)
    for yy in range(h):
        for xx in range(w):
            t = min(1, math.hypot(xx - cx * w, yy - cy * h) / R)
            px[xx, yy] = tuple(int(inner[k] + (outer[k] - inner[k]) * t) for k in range(3))
    return g


def glow(size, center, radius, color, alpha=170):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x, y = center
    d.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color + (alpha,))
    return layer.filter(ImageFilter.GaussianBlur(radius * 0.45))


# ---------------------------------------------------------------- аватарка бота: проводница на фоне луны
# Кадр из заставки (09.11.2026 сдвинут влево на 50 px: раньше голова уезжала вправо и круг резал цветок), с полями по
# 40 px — увеличение не портит края; ×4 через Topaz Video и сжатие до 1024 (Telegram сам уменьшит до своих 640 — резче).
TOPAZ = r'C:\Program Files\Topaz Labs LLC\Topaz Video\ffmpeg.exe'
TOPAZ_MODELS = r'C:\ProgramData\Topaz Labs LLC\Topaz Video\models'


def upscale(img, k=4):
    """×k (2 или 4). Topaz Video, модель iris-3: из трёх (iris-3, prob-4, ghq-5) чище всех держит линии туши и скринтон —
    prob-4 замазывает волосы «маслом», ghq-5 даёт зерно. Картинку Topaz берёт как видео из одного кадра (берём третий).
    Нет Topaz — обычный LANCZOS."""
    if not os.path.exists(TOPAZ):
        return img.resize((img.width * k, img.height * k), Image.LANCZOS)
    import tempfile, subprocess
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, 'in.png')
        img.save(src)
        env = {**os.environ, 'TVAI_MODEL_DIR': TOPAZ_MODELS, 'TVAI_MODEL_DATA_DIR': TOPAZ_MODELS}
        subprocess.run([TOPAZ, '-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-framerate', '1', '-i', src, '-frames:v', '3',
                        '-vf', f'format=rgb48le,tvai_up=model=iris-3:scale={k}:estimate=8', os.path.join(tmp, 'up-%d.png')],
                       check=True, cwd=os.path.dirname(TOPAZ), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return Image.open(os.path.join(tmp, 'up-3.png')).convert('RGB')


def bubble(draw, box, tail, fill, ink, width):
    """Облачко: скруглённый прямоугольник с хвостиком (tail — три точки), обводка тушью."""
    x0, y0, x1, y1 = box
    r = (y1 - y0) * 0.42
    draw.polygon(tail, fill=ink)
    draw.rounded_rectangle(box, r, fill=ink)
    inner = [(tail[0][0] + width * 0.9, tail[0][1] - width * 0.4), (tail[1][0] + width * 0.55, tail[1][1] - width * 1.3), (tail[2][0] - width * 0.9, tail[2][1] - width * 0.4)]
    draw.rounded_rectangle((x0 + width, y0 + width, x1 - width, y1 - width), r - width, fill=fill)
    draw.polygon(inner, fill=fill)


def avatars():
    """Аватарки бота, канала и чата (только русские: на них нет текста)."""
    art = Image.open(os.path.join(VIS, 'splash', 'art.webp')).convert('RGB')
    x0, y0, side, pad = 280, 110, 460, 40
    big = upscale(art.crop((x0 - pad, y0 - pad, x0 + side + pad, y0 + side + pad)))
    bot_ava = big.crop((pad * 4, pad * 4, big.width - pad * 4, big.height - pad * 4)).resize((1024, 1024), Image.LANCZOS)
    bot_ava.save(os.path.join(OUT, 'bot-avatar.png'), optimize=True)

    # ---------------------------------------------------------------- аватарка канала: логотип на ночном фоне с луной
    S = 640
    ch = radial((S, S), (58, 28, 104), (16, 8, 32), cy=0.5, rad=0.62).convert('RGBA')
    moon = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    md = ImageDraw.Draw(moon)
    md.ellipse((110, 70, 530, 490), fill=(196, 120, 220, 70))
    ch = Image.alpha_composite(ch, moon.filter(ImageFilter.GaussianBlur(26)))
    ch = Image.alpha_composite(ch, screentone((S, S), step=10, r=1.5, color=(255, 214, 255, 16)))
    logo_mark = Image.open(os.path.join(VIS, 'logo-mark.webp')).convert('RGBA')
    logo_mark = logo_mark.crop(logo_mark.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())  # без пустых полей
    lw = 540
    lm = logo_mark.resize((lw, round(logo_mark.height * lw / logo_mark.width)), Image.LANCZOS)
    ch = Image.alpha_composite(ch, glow((S, S), (S // 2, S // 2), 190, (236, 143, 255), 90))
    ch.alpha_composite(lm, ((S - lm.width) // 2, (S - lm.height) // 2 + 6))
    ch.convert('RGB').save(os.path.join(OUT, 'channel-avatar.png'))

    # ---------------------------------------------------------------- аватарка чата: облачко реплики с логотипом
    # Чем отличается от остальных: бот — проводница, канал — логотип на ночном фоне, чат — логотип в облачке реплики,
    # за ним второе облачко с многоточием (как на значке «Поддержка» в игре). Рисуется вдвое крупнее и сжимается — ровные края.
    K = 2
    SC = S * K
    chat = radial((SC, SC), (122, 46, 140), (22, 9, 40), cx=0.5, cy=0.42, rad=0.7).convert('RGBA')
    chat = Image.alpha_composite(chat, glow((SC, SC), (SC // 2, int(SC * 0.44)), 300 * K // 2, (255, 140, 214), 80))
    chat = Image.alpha_composite(chat, screentone((SC, SC), step=10 * K, r=1.5 * K, color=(255, 214, 255, 16)))
    d = ImageDraw.Draw(chat)
    # заднее облачко — розовое, с многоточием
    bubble(d, (300 * K, 96 * K, 560 * K, 250 * K), [(470 * K, 236 * K), (520 * K, 300 * K), (500 * K, 236 * K)], (255, 156, 232, 255), INK + (255,), 9 * K)
    for i in range(3):
        cx = (372 + i * 58) * K
        d.ellipse((cx - 17 * K, 156 * K, cx + 17 * K, 190 * K), fill=INK + (255,))
    # переднее облачко — белое, с логотипом
    bubble(d, (58 * K, 196 * K, 584 * K, 472 * K), [(150 * K, 456 * K), (112 * K, 560 * K), (236 * K, 462 * K)], (255, 250, 255, 255), INK + (255,), 11 * K)
    lw = 430 * K
    lm2 = logo_mark.resize((lw, round(logo_mark.height * lw / logo_mark.width)), Image.LANCZOS)
    chat.alpha_composite(lm2, ((58 * K + 584 * K - lw) // 2, (196 * K + 472 * K - lm2.height) // 2 + 4 * K))
    chat.resize((S, S), Image.LANCZOS).convert('RGB').save(os.path.join(OUT, 'chat-avatar.png'))


# ---------------------------------------------------------------- приветствие на /start и картинка над описанием бота
# Арт — welcome-art.jpg (проводница машет, веер карт, логотип справа вверху; чистый, без подписи). Под логотипом — подпись
# шрифтами игры: в окне «Что умеет этот бот?» текст сам по себе без шрифтов, оформить его можно только картинкой.
# Без цифр: версы добавляются. Выход: public/visuals/tg-welcome.jpg (1280×720, фото к приветствию; в index.js
# с ?v= — Telegram и Cloudflare держат старую картинку по адресу) и bot-description.png (640×360, ставит @BotFather).
# Качество: арт ×2 через Topaz (тот же iris-3, что у аватарки), подпись — сразу в двойном размере; из мастера 2560×1440
# уменьшаются и фото приветствия, и картинка для @BotFather — резче, чем рисовать в 1280.
F = 2
dela_w = (font('dela-gothic-one-400-cyrillic.woff2', 50 * F), font('dela-gothic-one-400-latin.woff2', 50 * F))
mplus_w = (font('m-plus-rounded-1c-800-cyrillic.woff2', 27 * F), font('m-plus-rounded-1c-800-latin.woff2', 27 * F))
# Подписи на картинках бота. Английские (английская версия игры, 09.11.2026) подобраны по ширине: строка заголовка
# в кадре 1280 — не шире ~540 px (Dela Gothic One 50 px), иначе вылезает из тёмной подложки.
TEXT = {
    'ru': {
        'welcome': ['собирай тянок', 'из любимых аниме'], 'welcome_tag': 'новые аниме — регулярно',
        'support': (['поддержка'], 'напиши — ответим'),
        'paysupport': (['помощь', 'с оплатой'], 'покупки за звёзды'),
        'terms': (['условия', 'покупок'], 'коротко и честно'),
        'invite': ['залетай', 'со мной'],
        'remind': {
            'box': (['сундук дня'], 'искры или крутки внутри'),
            'idle': (['тянки', 'скучают'], 'сундук и задания обновились'),
            'friend': (['заявка', 'в друзья'], 'ответь в игре'),
            'trade': (['обмен', 'осколками'], 'посмотри предложение'),
            'duel': (['живой бой'], 'прими вызов в игре'),
            'abyss': (['бездна'], 'звёзды недели ждут'),
        },
    },
    'en': {
        'welcome': ['collect waifus', 'from fave anime'], 'welcome_tag': 'new anime regularly', 'logo_caption': 'card game',
        'support': (['support'], "write — we'll reply"),
        'paysupport': (['payment', 'help'], 'purchases for Stars'),
        'terms': (['purchase', 'terms'], 'short and honest'),
        'invite': ['jump in', 'with me'],
        'remind': {
            'box': (['daily chest'], 'sparks or pulls inside'),
            'idle': (['waifus', 'miss you'], 'chest and tasks refreshed'),
            'friend': (['friend', 'request'], 'answer in the game'),
            'trade': (['shard', 'trade'], 'see the offer'),
            'duel': (['live battle'], 'accept in the game'),
            'abyss': (['the abyss'], 'weekly stars await'),
        },
    },
}
SUFFIX = {'ru': '', 'en': '-en'}  # tg-welcome.jpg / tg-welcome-en.jpg и т. д.


def clear_logo_caption(img):
    """Под логотипом в арте приветствия нарисовано «карточная игра» — для английской картинки полоса закрывается куском
    чистого фона прямо под ней (та же фактура), края мягкие (кадр 1280×720, до увеличения)."""
    x0, y0, x1, y1 = 806, 172, 1084, 200
    dy = y1 - y0 + 2
    patch = img.crop((x0, y0 + dy, x1, y1 + dy))
    mask = Image.new('L', patch.size, 0)
    ImageDraw.Draw(mask).rectangle((6, 3, patch.width - 7, patch.height - 4), fill=255)
    img.paste(patch, (x0, y0), mask.filter(ImageFilter.GaussianBlur(3)))
    return img


def logo_caption(draw, text):
    """Подпись под логотипом вместо стёртой: белая, вразрядку, высота строчных и центр — как у русской (кадр ×F)."""
    fnt = font('m-plus-rounded-1c-800-latin.woff2', 21 * F)
    track = 0.28 * 21 * F
    ws = [draw.textlength(ch, font=fnt) for ch in text]
    x = 946 * F - (sum(ws) + track * (len(text) - 1)) / 2
    y = 181 * F - draw.textbbox((0, 0), 'a', font=fnt)[1]
    for ch, w in zip(text, ws):
        draw.text((x, y), ch, font=fnt, fill=(255, 255, 255))
        x += w + track


def welcome_image(lang):
    T = TEXT[lang]
    art = Image.open(os.path.join(OUT, 'welcome-art.jpg')).convert('RGB')
    if T.get('logo_caption'):
        art = clear_logo_caption(art)
    welcome = upscale(art, F).convert('RGBA')
    WX = 972 * F  # центр логотипа на арте
    # мягкая тень под подписью — читается на любом фоне арта
    shade = Image.new('RGBA', welcome.size, (0, 0, 0, 0))
    ImageDraw.Draw(shade).rounded_rectangle((WX - 280 * F, 226 * F, WX + 280 * F, 392 * F), 60 * F, fill=(14, 6, 30, 150))
    welcome = Image.alpha_composite(welcome, shade.filter(ImageFilter.GaussianBlur(22 * F)))
    dw = ImageDraw.Draw(welcome)
    if T.get('logo_caption'):
        logo_caption(dw, T['logo_caption'])
    mixed(dw, (0, 238 * F), T['welcome'][0], dela_w, (255, 243, 220), stroke=6 * F, anchor_center=WX)
    mixed(dw, (0, 296 * F), T['welcome'][1], dela_w, (255, 243, 220), stroke=6 * F, anchor_center=WX)
    # плашка («новые аниме — регулярно»): розовая с обводкой тушью, как кнопки игры
    tag = T['welcome_tag']
    tw = sum(dw.textlength(ch, font=mplus_w[0] if 'Ѐ' <= ch <= 'ӿ' else mplus_w[1]) for ch in tag)
    pad_x, ty = 22 * F, 360 * F
    dw.rounded_rectangle((WX - tw / 2 - pad_x - 4 * F, ty - 4 * F, WX + tw / 2 + pad_x + 4 * F, ty + 44 * F), 26 * F, fill=INK)
    dw.rounded_rectangle((WX - tw / 2 - pad_x, ty, WX + tw / 2 + pad_x, ty + 40 * F), 22 * F, fill=(255, 122, 214))
    mixed(dw, (0, ty + 4 * F), tag, mplus_w, (40, 8, 52), anchor_center=WX)
    welcome = welcome.convert('RGB')
    welcome.save(os.path.join(VIS, f'tg-welcome{SUFFIX[lang]}.jpg'), quality=90)  # 2560×1440: Telegram сам сделает размеры для чата
    if lang == 'ru':  # картинка над описанием бота в @BotFather — одна на все языки
        welcome.resize((640, 360), Image.LANCZOS).save(os.path.join(OUT, 'bot-description.png'))


# ---------------------------------------------------------------- картинки к командам бота: /support, /paysupport, /terms
# Арт — картинки напоминаний (public/visuals/bot/*.jpg: проводница слева, справа пустая тёмная сцена): письмо — «напиши
# нам», сундук — покупки, карты со стрелками обмена — сделка. Справа — логотип, заголовок шрифтами игры и плашка, как
# у приветствия; ×2 через Topaz и подпись в двойном размере. Выход: public/visuals/bot/cmd-<команда>.jpg (2560×1440;
# в payments.js — с ?v=: заменил картинку — подними число).
logo_cmd = Image.open(os.path.join(VIS, 'logo-mark.webp')).convert('RGBA')
logo_cmd = logo_cmd.crop(logo_cmd.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())


def pill(draw, cx, y, text):
    """Плашка: розовая с обводкой тушью, как кнопки игры (та же, что «новые аниме — регулярно»)."""
    tw = sum(draw.textlength(ch, font=mplus_w[0] if 'Ѐ' <= ch <= 'ӿ' else mplus_w[1]) for ch in text)
    px = 22 * F
    draw.rounded_rectangle((cx - tw / 2 - px - 4 * F, y - 4 * F, cx + tw / 2 + px + 4 * F, y + 44 * F), 26 * F, fill=INK)
    draw.rounded_rectangle((cx - tw / 2 - px, y, cx + tw / 2 + px, y + 40 * F), 22 * F, fill=(255, 122, 214))
    mixed(draw, (0, y + 4 * F), text, mplus_w, (40, 8, 52), anchor_center=cx)


_art2x = {}


def art2x(path):
    """Арт ×2 — один раз на файл: из одного арта собирается несколько картинок (русская, английская, команда, напоминание).
    Арт уже крупный (17.11.2026: invite-art.jpg из Nano Banana Pro в 2K) — без увеличения, только под кадр 1280×720 × F."""
    if path not in _art2x:
        img = Image.open(path).convert('RGB')
        _art2x[path] = img.resize((1280 * F, 720 * F), Image.LANCZOS) if img.width >= 1280 * F else upscale(img, F)
    return _art2x[path].copy()


def command_banner(src, lines, tag, out, cx=960):
    """src — имя в public/visuals/bot или полный путь; cx — центр блока по горизонтали (в кадре 1280)."""
    img = art2x(os.path.join(VIS, 'bot', src)).convert('RGBA')
    cx = cx * F
    lw = 300 * F
    lg = logo_cmd.resize((lw, round(logo_cmd.height * lw / logo_cmd.width)), Image.LANCZOS)
    block = lg.height + 22 * F + len(lines) * 58 * F + 18 * F + 44 * F
    top = 360 * F - block // 2
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shade).rounded_rectangle((cx - 290 * F, top - 24 * F, cx + 290 * F, top + block + 24 * F), 60 * F, fill=(14, 6, 30, 150))
    img = Image.alpha_composite(img, shade.filter(ImageFilter.GaussianBlur(24 * F)))
    img.alpha_composite(lg, (cx - lw // 2, top))
    d = ImageDraw.Draw(img)
    y = top + lg.height + 22 * F
    for line in lines:
        mixed(d, (0, y), line, dela_w, (255, 243, 220), stroke=6 * F, anchor_center=cx)
        y += 58 * F
    pill(d, cx, y + 18 * F, tag)
    img.convert('RGB').save(os.path.join(VIS, 'bot', out), quality=90)


def command_images(lang):
    for name, src in (('support', 'friend.jpg'), ('paysupport', 'box.jpg'), ('terms', 'trade.jpg')):
        lines, tag = TEXT[lang][name]
        command_banner(src, lines, tag, f'cmd-{name}{SUFFIX[lang]}.jpg')


# ---------------------------------------------------------------- картинки напоминаний бота (server/notify.js)
# Те же чистые арты (public/visuals/bot/box|idle|friend|trade.jpg) с логотипом, заголовком и плашкой — как у команд и
# приветствия (12.11.2026: до этого напоминания шли чистым артом, и рядом с остальными сообщениями бота выглядели чужими).
# Вызов на живой бой — арт обмена со своим заголовком. Чисел на картинках нет: цифры живут в config.js и меняются.
# Выход: public/visuals/bot/remind-<вид>.jpg и remind-<вид>-en.jpg (2560×1440; в notify.js — с ?v=PHOTO_VER: заменил
# картинку — подними число). Только их: python promo/telegram/make.py remind
# Бездна (04.12.2026, напоминания abyssNew / abyssEnd): арт итога победы Бездны (проводница ночью на краю провала) — она справа,
# слева море и луна, поэтому блок текста слева (cx). Одну картинку: python promo/telegram/make.py remind abyss
REMIND_ART = {'box': 'box.jpg', 'idle': 'idle.jpg', 'friend': 'friend.jpg', 'trade': 'trade.jpg', 'duel': 'trade.jpg',
              'abyss': (os.path.join(VIS, 'abyss-victory.webp'), 330)}


def reminder_images(lang, only=None):
    for kind, src in REMIND_ART.items():
        if only and kind not in only:
            continue
        src, cx = src if isinstance(src, tuple) else (src, 960)
        lines, tag = TEXT[lang]['remind'][kind]
        command_banner(src, lines, tag, f'remind-{kind}{SUFFIX[lang]}.jpg', cx=cx)


# ---------------------------------------------------------------- приглашение друга: «Позвать друга» в профиле
# Арт — invite-art.jpg (Codex по образцу visuals/bot/friend.jpg, 09.11.2026: проводница подмигивает, манит рукой и
# держит веер из десяти золотых билетов; справа пустая сцена). Сверху — логотип, «залетай со мной» и плашка с подарком
# другу: число круток берётся из REFERRAL.invitee в server/config.js (поменялось — пересобери). Блок чуть правее, чем у
# команд, — иначе тень ложится на руку. Выход: public/visuals/bot/ref-invite.jpg (2560×1440) — фото сообщения-приглашения
# (INVITE_IMAGE в server/game/referral.js, с ?v=: заменил картинку — подними число).
def invite_image(lang):
    cfg_js = open(os.path.join(ROOT, 'server', 'config.js'), encoding='utf-8').read()
    n_inv = int(re.search(r'invitee: \{ ticketsVerse: (\d+)', cfg_js).group(1))
    m_inv = n_inv % 100
    w_inv = 'круток' if 10 < m_inv < 20 or m_inv % 10 not in (1, 2, 3, 4) else 'крутка' if m_inv % 10 == 1 else 'крутки'
    tag = f'{n_inv} {w_inv} в подарок' if lang == 'ru' else f'{n_inv} pull{"" if n_inv == 1 else "s"} as a gift'
    command_banner(os.path.join(OUT, 'invite-art.jpg'), TEXT[lang]['invite'], tag, f'ref-invite{SUFFIX[lang]}.jpg', cx=985)


# ---------------------------------------------------------------- первый пост: 1280×720
def post_image():
    art = Image.open(os.path.join(VIS, 'splash', 'art.webp')).convert('RGB')
    W, H = 1280, 720
    post = radial((W, H), (52, 24, 94), (14, 7, 28), cx=0.62, cy=0.5, rad=0.7).convert('RGBA')
    post = Image.alpha_composite(post, screentone((W, H), step=11, r=1.6, color=(255, 214, 255, 14)))
    # слева — проводница под луной (арт заставки), правый край растворяется в фоне
    side = art.resize((480, 720), Image.LANCZOS).convert('RGBA')
    mask = Image.new('L', side.size, 255)
    mdraw = ImageDraw.Draw(mask)
    for k in range(110):
        mdraw.line([(side.width - 1 - k, 0), (side.width - 1 - k, side.height)], fill=int(255 * k / 110))
    side.putalpha(mask)
    post.alpha_composite(side, (0, 0))
    # справа — логотип, подпись и веер рубашек пяти редкостей
    logo = Image.open(os.path.join(VIS, 'logo.webp')).convert('RGBA')
    lw = 540
    lg = logo.resize((lw, round(logo.height * lw / logo.width)), Image.LANCZOS)
    cx = 865
    post = Image.alpha_composite(post, glow((W, H), (cx, 140), 170, (236, 143, 255), 70))
    post.alpha_composite(lg, (cx - lw // 2, 40))
    d = ImageDraw.Draw(post)
    dela = (font('dela-gothic-one-400-cyrillic.woff2', 50), font('dela-gothic-one-400-latin.woff2', 50))
    mplus = (font('m-plus-rounded-1c-800-cyrillic.woff2', 27), font('m-plus-rounded-1c-800-latin.woff2', 27))
    mixed(d, (0, 262), 'собирай тянок', dela, (255, 243, 220), stroke=5, anchor_center=cx)
    mixed(d, (0, 326), 'из любимых аниме', dela, (255, 243, 220), stroke=5, anchor_center=cx)
    mixed(d, (0, 408), '135 тянок · 9 аниме · бои на подиуме', mplus, (232, 208, 255), stroke=3, anchor_center=cx)
    # веер карт
    post = Image.alpha_composite(post, glow((W, H), (cx, 640), 230, (255, 120, 210), 95))
    backs = ['common', 'rare', 'epic', 'legendary', 'mythic']
    fan = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    cw, chh = 144, 216
    for k, r in enumerate(backs):
        card = Image.open(os.path.join(VIS, f'back-{r}.webp')).convert('RGBA').resize((cw, chh), Image.LANCZOS)
        ang = (k - 2) * 13
        rot = card.rotate(-ang, resample=Image.BICUBIC, expand=True)
        # по дуге: центр вращения далеко внизу
        R = 620
        a = math.radians(ang)
        px = cx + R * math.sin(a) - rot.width / 2
        py = 452 + R * (1 - math.cos(a))
        shadow = Image.new('RGBA', rot.size, (0, 0, 0, 0))
        shadow.putalpha(rot.getchannel('A').point(lambda v: v * 0.55))
        fan.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(8)), (int(px) + 6, int(py) + 10))
        fan.alpha_composite(rot, (int(px), int(py)))
    post = Image.alpha_composite(post, fan)
    post.convert('RGB').save(os.path.join(OUT, 'post-1.jpg'), quality=92)


if __name__ == '__main__':
    langs = [a for a in sys.argv[1:] if a in TEXT] or list(TEXT)
    if 'remind' in sys.argv[1:]:  # только напоминания: остальные картинки не пересобираются (у них свои ?v=)
        only = [a for a in sys.argv[1:] if a in REMIND_ART]  # «remind abyss» — только эти виды
        for lang in langs:
            reminder_images(lang, only)
        print('готово:', ', '.join(sorted(f for f in os.listdir(os.path.join(VIS, 'bot')) if f.startswith('remind-'))))
        sys.exit(0)
    if 'ru' in langs:
        avatars()
    for lang in langs:
        welcome_image(lang)
        command_images(lang)
        reminder_images(lang)
        invite_image(lang)
    if 'ru' in langs:
        post_image()
    print('готово:', ', '.join(sorted(f for f in os.listdir(OUT) if f.endswith(('.png', '.jpg')))))
