"""Красно-чёрная звезда Преображения из золотой: public/visuals/profile/star-big.webp → star-big-red.webp.

Та же рисовка (контур тушью, грани, скринтон, штриховка), перекрашенная по яркости в красно-чёрную шкалу:
тушь — почти чёрная, тёмные грани — бордовые, светлые — алые, блик — бледно-розовый; к низу звезда темнее
(градиент сверху вниз, как у красно-чёрных звёзд на картах). Поменяли золотую — пересобрать:

    python tools/red-star.py

Нужен Pillow.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public' / 'visuals' / 'profile' / 'star-big.webp'
OUT = ROOT / 'public' / 'visuals' / 'profile' / 'star-big-red.webp'

# шкала по яркости исходника (0 — тушь, 1 — белый блик)
STOPS = [(0.00, (12, 0, 4)), (0.22, (34, 2, 9)), (0.42, (70, 4, 18)), (0.55, (128, 8, 30)),
         (0.72, (236, 34, 58)), (0.84, (255, 96, 112)), (1.00, (255, 238, 240))]
BOTTOM_DARK = 0.45  # насколько темнее низ звезды


def ramp(t):
    for (a, ca), (b, cb) in zip(STOPS, STOPS[1:]):
        if t <= b:
            k = (t - a) / (b - a) if b > a else 0
            return tuple(ca[i] + (cb[i] - ca[i]) * k for i in range(3))
    return STOPS[-1][1]


def main():
    im = Image.open(SRC).convert('RGBA')
    w, h = im.size
    px = im.load()
    top, bottom = im.split()[3].point(lambda v: 255 if v > 40 else 0).getbbox()[1::2]
    for y in range(h):
        dk = max(0.0, min(1.0, (y - top) / max(1, bottom - top))) ** 1.4 * BOTTOM_DARK
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
            cr, cg, cb = ramp(lum)
            k = dk if lum > 0.15 else 0  # контур тушью не затемняем — остаётся чётким
            px[x, y] = (round(cr * (1 - k) + 22 * k), round(cg * (1 - k)), round(cb * (1 - k) + 6 * k), a)
    im.save(OUT, 'WEBP', quality=92, method=6)
    print('готово:', OUT.relative_to(ROOT))


if __name__ == '__main__':
    main()
