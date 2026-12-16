"""Картинки набора верса из исходников генератора (обычно 2K) — в размеры игры.

    python tools/verse-art.py cover <верс> <исходник>   -> public/banners/<верс>.webp        (1280x720, WebP q82)
    python tools/verse-art.py verse <верс> <исходник>   -> public/verses/<верс>.webp         (720x1080, WebP q78)
    python tools/verse-art.py card <верс> <исходник>    -> public/verses/card/<верс>.webp    (800x1000, WebP q80)
    python tools/verse-art.py pack <верс> <исходник>    -> public/visuals/packs/<верс>.webp  (660x1020, с прозрачностью)
    python tools/verse-art.py shop <исходник>           -> public/visuals/shop-lavka.webp    (1024x1536, WebP q82)
    python tools/verse-art.py all <папка>               — всё, что лежит в папке: <верс>-cover.png, <верс>-card.png,
                                                          <верс>-verse.png, <верс>-pack.png, shop.png

Картинки верса - две: verses/<верс>.webp (2:3) - фон сцены «верс собран», verses/card/<верс>.webp (4:5) - фон под карточкой
тянки (середину закрывает карта, узнаваемое - по бокам). Обложка и фоны обрезаются по центру до своих пропорций и
уменьшаются. Пакет генератор рисует на ровном цветном фоне: фон убирается заливкой от краёв кадра, у кромки прозрачность считается по доле фонового цвета, сам цвет
от фона очищается (иначе вокруг пакета цветная кайма); пакет ставится по центру кадра 660x1020 во всю высоту. Для
пакета печатается доля высоты, где кончается верхний обжим, — её нужно вписать в PACK_CUT (app.js): по этой линии
обжим срывается, когда набор открывают. У обжима с продольными складками оценка ошибается (берёт складку посреди
полосы) — долю проверять глазами.

После замены: python tools/thumbs.py (мелкие копии banners/sm) и поднять ?v= у этих картинок в app.js, phase2.js,
fx.js и visuals.css — с ?v= картинка кэшируется у игроков навсегда. Ролик-петлю обложки (banners/<верс>.mp4) после
замены картинки нужно пересобрать (tools/prompts/verse-kit.md) или убрать верс из LOOP_BANNERS в fx.js.
Как нарисованы картинки 15.11.2026 — tools/prompts/verse-kit.md. Нужны Pillow и numpy; для пакета ещё OpenCV."""
import glob, os, sys
from PIL import Image

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
KINDS = {  # вид: (папка, размер, качество)
    'cover': ('banners', (1280, 720), 82),
    'verse': ('verses', (720, 1080), 78),
    'card': ('verses/card', (800, 1000), 80),
}
PACK = (660, 1020)
SHOP = (1024, 1536)


def fit(im, size):
    """Обрезка по центру до нужных пропорций и уменьшение."""
    w, h = im.size
    want = size[0] / size[1]
    if w / h > want:
        nw = round(h * want)
        x = (w - nw) // 2
        im = im.crop((x, 0, x + nw, h))
    else:
        nh = round(w / want)
        y = (h - nh) // 2
        im = im.crop((0, y, w, y + nh))
    return im.resize(size, Image.LANCZOS)


def flat(kind, vid, src):
    folder, size, q = KINDS[kind]
    im = Image.open(src).convert('RGB')
    dst = os.path.join(PUB, folder, vid + '.webp')
    fit(im, size).save(dst, 'WEBP', quality=q, method=6)
    print(f'{folder}/{vid}.webp {size[0]}x{size[1]} {os.path.getsize(dst) // 1024} KB  <- {os.path.basename(src)} {im.width}x{im.height}')


def shop(src):
    im = Image.open(src).convert('RGB')
    dst = os.path.join(PUB, 'visuals', 'shop-lavka.webp')
    fit(im, SHOP).save(dst, 'WEBP', quality=82, method=6)
    print(f'visuals/shop-lavka.webp {SHOP[0]}x{SHOP[1]} {os.path.getsize(dst) // 1024} KB  <- {os.path.basename(src)} {im.width}x{im.height}')


def pack(vid, src):
    import numpy as np, cv2
    im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
    edge = np.concatenate([im[:6].reshape(-1, 3), im[-6:].reshape(-1, 3), im[:, :6].reshape(-1, 3), im[:, -6:].reshape(-1, 3)])
    bg = np.median(edge, axis=0)                                  # цвет фона — по краям кадра
    dist = np.sqrt(((im - bg) ** 2).sum(axis=2))
    near = (dist < 110).astype(np.uint8)
    _, lab = cv2.connectedComponents(near, connectivity=4)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    back = np.isin(lab, list(border)) & (near > 0)                # фон — только то, что связано с краем кадра
    solid = cv2.morphologyEx((~back).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(np.float32)
    band = cv2.dilate(back.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
    alpha = np.where(band, np.minimum(np.clip(dist / 150.0, 0, 1), solid + (~back)), solid)
    alpha = np.clip(np.where(back, 0, alpha), 0, 1)
    a3 = np.maximum(alpha, 0.05)[..., None]
    fg = np.clip(np.where((alpha[..., None] < 0.999) & (alpha[..., None] > 0), (im - (1 - a3) * bg) / a3, im), 0, 255)
    # контур тушью у самой кромки генератор подкрашивает фоном (чёрная линия выходит тёмно-зелёной): в полосе у края
    # каналы фонового цвета не выше остальных. Цвет фона под пакет выбирается так, чтобы у фольги этих каналов не было
    key = bg > 128
    if key.any() and not key.all():
        rim = cv2.dilate(back.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
        cap = fg[..., ~key].max(axis=2)
        for ch in np.nonzero(key)[0]:
            fg[..., ch] = np.where(rim, np.minimum(fg[..., ch], cap), fg[..., ch])
    ys, xs = np.nonzero(alpha > 0.5)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    pm = np.dstack([fg, alpha * 255])[y0:y1, x0:x1].astype(np.float32)
    pm[..., :3] *= pm[..., 3:4] / 255.0                           # уменьшение — с весом прозрачности
    k = min(PACK[1] / pm.shape[0], PACK[0] / pm.shape[1])
    nw, nh = round(pm.shape[1] * k), round(pm.shape[0] * k)
    sm = cv2.resize(pm, (nw, nh), interpolation=cv2.INTER_AREA)
    al = sm[..., 3:4]
    rgb = np.where(al > 0, sm[..., :3] / np.maximum(al, 1e-3) * 255.0, 0)
    canvas = np.zeros((PACK[1], PACK[0], 4), np.uint8)
    ox, oy = (PACK[0] - nw) // 2, (PACK[1] - nh) // 2
    canvas[oy:oy + nh, ox:ox + nw] = np.dstack([np.clip(rgb, 0, 255), al]).astype(np.uint8)
    dst = os.path.join(PUB, 'visuals', 'packs', vid + '.webp')
    Image.fromarray(canvas, 'RGBA').save(dst, 'WEBP', quality=90, method=6)
    # где кончается верхний обжим: первая строка ниже верхнего края, где яркость по ширине пакета резко меняется после
    # полос обжима, — считается по самой заметной горизонтальной границе в верхних 12% пакета
    g = cv2.cvtColor(canvas[oy:oy + nh, ox + nw // 5:ox + nw - nw // 5, :3], cv2.COLOR_RGB2GRAY).astype(np.float32)
    rows = g.mean(axis=1)
    top = int(nh * 0.035), int(nh * 0.12)
    step = np.abs(np.diff(cv2.GaussianBlur(rows.reshape(-1, 1), (1, 0), 0, sigmaY=1.2).ravel()))
    cutrow = top[0] + int(np.argmax(step[top[0]:top[1]]))
    print(f'visuals/packs/{vid}.webp {PACK[0]}x{PACK[1]} {os.path.getsize(dst) // 1024} KB  <- {os.path.basename(src)}; '
          f'пакет {nw}x{nh}, фон {[int(v) for v in bg]}; верхний обжим кончается на {(oy + cutrow) / PACK[1]:.4f} высоты (PACK_CUT)')


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == 'all':
        n = 0
        for src in sorted(glob.glob(os.path.join(a[1], '*.png'))):
            name = os.path.splitext(os.path.basename(src))[0]
            if name == 'shop': shop(src); n += 1; continue
            vid, _, kind = name.rpartition('-')
            if kind in KINDS: flat(kind, vid, src); n += 1
            elif kind == 'pack': pack(vid, src); n += 1
        if not n: sys.exit(f'в {a[1]} нет файлов <верс>-cover.png, <верс>-card.png, <верс>-verse.png, <верс>-pack.png, shop.png')
    elif len(a) == 3 and a[0] in KINDS: flat(a[0], a[1], a[2])
    elif len(a) == 3 and a[0] == 'pack': pack(a[1], a[2])
    elif len(a) == 2 and a[0] == 'shop': shop(a[1])
    else: sys.exit(__doc__)
