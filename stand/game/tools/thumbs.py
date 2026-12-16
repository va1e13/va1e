"""Уменьшенные копии картинок интерфейса для мест, где они показываются мелко (как web/sm у артов карт).
Ширина копии — с запасом под экран телефона x3,5 в самом крупном мелком показе, поэтому на экране она не отличается
от полной картинки, а весит в 5–10 раз меньше. Полные картинки остаются для крупных показов.

    python tools/thumbs.py          — сделать недостающие и устаревшие (оригинал новее копии)
    python tools/thumbs.py --all    — пересобрать все

Заменил картинку острова, баннера, проводницы или босса — запусти, иначе в мелких местах останется старая.
Нужен Pillow (pip install pillow)."""
import glob, os, sys
from PIL import Image

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')

# (что, куда, ширина копии) — где показываются мелко:
SETS = [
    # список островов 92×52, «Дальше …» на арене 54×31, новый остров в итоге боя 56×56
    ('islands/*.webp', 'islands/sm', 384),
    # кнопки версов в перековке 163×54 (обрезка по ширине)
    ('banners/*.webp', 'banners/sm', 576),
    # проводница в совете на арене 50×50, в окнах «не хватает искр» 72×72 и подтверждения крутки 84 px
    ('visuals/mascot-thinking.webp', 'visuals/sm', 320),
    # боссы Испытаний: sm — карта босса в бою (как web/sm у карт), xs — кружки 48 px (плашка на арене, ряд дней)
    ('visuals/bosses/*.webp', 'visuals/bosses/sm', 400),
    ('visuals/bosses/*.webp', 'visuals/bosses/xs', 168),
]


def make(rebuild=False):
    made = 0
    for pattern, out_dir, width in SETS:
        os.makedirs(os.path.join(PUB, out_dir), exist_ok=True)
        for src in sorted(glob.glob(os.path.join(PUB, pattern))):
            dst = os.path.join(PUB, out_dir, os.path.basename(src))
            if not rebuild and os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
                continue
            im = Image.open(src)
            im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
            if im.width > width:
                im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
            im.save(dst, 'WEBP', quality=90, method=6)
            made += 1
            print(os.path.relpath(dst, PUB).replace(os.sep, '/'), f'{im.width}x{im.height}', f'{os.path.getsize(src) // 1024} -> {os.path.getsize(dst) // 1024} KB')
    return made


if __name__ == '__main__':
    n = make('--all' in sys.argv)
    print('готово:', n, 'копий' if n else '(все копии уже свежие)')
