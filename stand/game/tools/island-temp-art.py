"""Временные картинки островов 10–13 (26.11.2026) — до настоящих, нарисованных в рисовке островов.

Сделаны из картинок самой игры перекраской (как Инферно — из арены босса Сукуны): рисунок и раскладка арены остаются
родными, меняются свет и цвет, сверху — немного деталей места.

    Атлантида     <- Пустынный оазис: затопленный дворец, свет сквозь воду, пузырьки
    Драконий пик  <- Сакура: храм в огненных сумерках, искры, дракон на фоне луны
    Зазеркалье    <- Остров новичков: отражён слева направо, цвета «с той стороны», блики
    Звёздный трон <- Ледяной дворец: дворец среди звёзд

    python tools/island-temp-art.py <папка>    — все четыре острова и полоса значков пути в папку (посмотреть)
    python tools/island-temp-art.py --force    — прямо в public: затрёт картинки 10–13, нарисованные 26.11.2026
                                                 (после этого — новые номера ?v=: ISLAND_V в fx.js, STAGE_V и ARENA27)

Что выходит: islands/<id>.webp (1280x720) и islands/sm/<id>.webp, battle/<id>.webp (1024x1536) и battle/<id>-base.webp
(подиум), значки 10–13 в visuals/islands/path-icons.webp. Нужны Pillow, numpy и opencv-python.
Настоящие нарисованы 26.11.2026 и стоят в игре: tools/prompts/islands-2026-11-26.md."""
import math, os, random, sys
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
OUT = next((x for x in sys.argv[1:] if not x.startswith('--')), ROOT)
ORDER = ['rookie', 'beach', 'neon', 'sakura', 'ice', 'oasis', 'sky', 'olympus', 'inferno']  # значки в полосе пути
NEW = ['atlantis', 'dragon', 'mirror', 'throne']
SRC = {'atlantis': 'oasis', 'dragon': 'sakura', 'mirror': 'rookie', 'throne': 'ice'}


def lum(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def gradmap(L, stops):
    xs = [s[0] for s in stops]
    return np.stack([np.interp(L, xs, [s[1][c] / 255 for s in stops]) for c in range(3)], axis=-1).astype(np.float32)


def lab_turn(rgb, deg, sat=1.0):
    """Поворот цвета с той же светлотой (в Lab): 180 — «цвета с той стороны»."""
    lab = cv2.cvtColor(rgb.astype(np.float32), cv2.COLOR_RGB2LAB)
    a, b = lab[..., 1].copy(), lab[..., 2].copy()
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    lab[..., 1] = (a * c - b * s) * sat
    lab[..., 2] = (a * s + b * c) * sat
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB), 0, 1)


def screen(rgb, a, color):
    col = np.array(color, np.float32) / 255
    return 1 - (1 - rgb) * (1 - a[..., None] * col)


def over(rgb, layer):
    """Слой RGBA (PIL, того же размера) поверх картинки."""
    l = np.asarray(layer).astype(np.float32) / 255
    return rgb * (1 - l[..., 3:4]) + l[..., :3] * l[..., 3:4]


# ---------- цвет места ----------
def tone(rgb, kind):
    L = lum(rgb)
    if kind == 'atlantis':  # под водой: всё в сине-бирюзовом, светлое — свет сверху
        g = gradmap(L, [(0, (3, 14, 34)), (0.25, (7, 52, 86)), (0.55, (22, 128, 150)), (0.8, (120, 206, 208)), (1, (222, 252, 246))])
        keep = np.clip(rgb * np.array([0.5, 0.95, 1.1], np.float32), 0, 1)
        out = g * 0.74 + keep * 0.26
        # красные и розовые цветы исходника остаются кораллами
        hsv = cv2.cvtColor(rgb.astype(np.float32), cv2.COLOR_RGB2HSV)
        red = ((hsv[..., 0] < 5) | (hsv[..., 0] > 322)) & (hsv[..., 1] > 0.5) & (hsv[..., 2] > 0.6)  # скалы исходника рыжие — не они
        m = cv2.GaussianBlur(red.astype(np.float32), (0, 0), 1.2)[..., None] * 0.62
        coral = np.clip(rgb * np.array([1.0, 0.62, 0.72], np.float32) + np.array([0.02, 0.05, 0.12], np.float32), 0, 1)
        return out * (1 - m) + coral * m
    if kind == 'dragon':  # огненные сумерки: тёмный базальт, красное небо, светлое — пламя
        g = gradmap(L, [(0, (14, 5, 9)), (0.28, (66, 15, 20)), (0.52, (108, 40, 36)), (0.76, (210, 104, 58)), (1, (255, 230, 168))])
        keep = np.clip(rgb * np.array([1.15, 0.72, 0.58], np.float32), 0, 1)
        return g * 0.72 + keep * 0.28
    if kind == 'mirror':  # цвета «с той стороны» при той же светлоте, чуть холоднее и в сиреневой дымке
        t = lab_turn(rgb, 180, 0.92)
        return np.clip(t * 0.9 + np.array([0.5, 0.36, 0.78], np.float32) * 0.1 * (0.4 + L[..., None] * 0.6) + 0.02, 0, 1)
    if kind == 'throne':  # ночь среди звёзд: индиго и фиолетовый, светлое — звёздное золото
        g = gradmap(L, [(0, (4, 2, 12)), (0.28, (22, 14, 62)), (0.55, (70, 54, 150)), (0.8, (176, 158, 240)), (1, (255, 247, 224))])
        keep = np.clip(rgb * np.array([0.86, 0.78, 1.15], np.float32), 0, 1)
        return g * 0.76 + keep * 0.24
    raise SystemExit(kind)


# ---------- детали места (поверх картинки острова и арены) ----------
def shafts(W, H, seed):  # столбы света сквозь воду
    S, rnd = 2, random.Random(seed)
    im = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(im)
    for _ in range(7):
        x, w0 = rnd.uniform(-0.05, 1.05) * W * S, rnd.uniform(0.012, 0.04) * W * S
        w1, lean, ln = w0 * rnd.uniform(2.4, 3.6), rnd.uniform(-0.22, 0.22) * W * S, rnd.uniform(0.5, 0.9) * H * S
        d.polygon([(x - w0, 0), (x + w0, 0), (x + lean + w1, ln), (x + lean - w1, ln)], fill=rnd.randint(80, 160))
    im = im.filter(ImageFilter.GaussianBlur(W * S * 0.022)).resize((W, H), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255 * (np.linspace(1, 0.1, H, dtype=np.float32)[:, None] ** 1.1)


def bubbles(W, H, seed, n):
    S, rnd = 3, random.Random(seed)
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cols = [rnd.uniform(0.06, 0.94) for _ in range(5)]
    for _ in range(n):
        x = (rnd.choice(cols) + rnd.uniform(-0.05, 0.05)) * W * S
        y, r = rnd.uniform(0.08, 0.97) * H * S, rnd.uniform(0.0035, 0.011) * W * S
        d.ellipse((x - r, y - r, x + r, y + r), fill=(200, 250, 255, 26), outline=(226, 255, 255, 190), width=max(2, int(r * 0.22)))
        d.ellipse((x - r * 0.55, y - r * 0.6, x - r * 0.1, y - r * 0.15), fill=(255, 255, 255, 215))
    return im.resize((W, H), Image.LANCZOS)


def fish(W, H, seed, n):  # стайка рыб — тёмные силуэты
    S, rnd = 4, random.Random(seed)
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy, ln = rnd.uniform(0.2, 0.42) * W, rnd.uniform(0.2, 0.3) * H, 0.022 * W
    for k in range(n):
        x, y = cx + (k % 4) * ln * 1.9 + rnd.uniform(-0.6, 0.6) * ln, cy + (k // 4) * ln * 0.9 + rnd.uniform(-0.5, 0.5) * ln
        l = ln * rnd.uniform(0.75, 1.15)
        ink = (6, 44, 70, 205)
        d.ellipse(((x - l * 0.5) * S, (y - l * 0.2) * S, (x + l * 0.5) * S, (y + l * 0.2) * S), fill=ink)
        d.polygon([((x - l * 0.42) * S, y * S), ((x - l * 0.85) * S, (y - l * 0.24) * S), ((x - l * 0.85) * S, (y + l * 0.24) * S)], fill=ink)
        d.polygon([((x - l * 0.05) * S, (y - l * 0.16) * S), ((x + l * 0.12) * S, (y - l * 0.4) * S), ((x + l * 0.22) * S, (y - l * 0.14) * S)], fill=ink)
    return im.resize((W, H), Image.LANCZOS)


def glows(W, H, seed, n, col, size, where=(0, 1, 0, 1), mask=None):  # искры и звёзды — мягкие светящиеся точки
    S, rnd = 2, random.Random(seed)
    a = np.zeros((H * S, W * S), np.float32)
    put = 0
    for _ in range(n * 30):
        if put >= n:
            break
        x, y = rnd.uniform(where[0], where[1]) * W, rnd.uniform(where[2], where[3]) * H
        if mask is not None and not mask[min(H - 1, int(y)), min(W - 1, int(x))]:
            continue
        r = rnd.uniform(*size) * W * S
        cv2.circle(a, (int(x * S), int(y * S)), max(1, int(r)), rnd.uniform(0.55, 1.0), -1, cv2.LINE_AA)
        put += 1
    core = cv2.GaussianBlur(a, (0, 0), W * S * 0.0012)
    halo = cv2.GaussianBlur(a, (0, 0), W * S * 0.006) * 2.2
    a = cv2.resize(np.clip(core + halo, 0, 1), (W, H), interpolation=cv2.INTER_AREA)
    lay = np.zeros((H, W, 4), np.float32)
    lay[..., :3] = np.array(col, np.float32) / 255
    lay[..., 3] = a
    return Image.fromarray((lay * 255).astype(np.uint8), 'RGBA')


def flares(W, H, seed, n, mask):  # несколько крупных звёзд с лучами
    S, rnd = 3, random.Random(seed)
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    put = 0
    for _ in range(n * 40):
        if put >= n:
            break
        x, y = rnd.uniform(0.03, 0.97) * W, rnd.uniform(0.02, 0.6) * H
        if not mask[int(y), int(x)]:
            continue
        r = rnd.uniform(0.008, 0.017) * W * S
        cx, cy = x * S, y * S
        for dx, dy in ((1, 0), (0, 1)):
            d.polygon([(cx - dx * r, cy - dy * r), (cx + dy * r * 0.09, cy + dx * r * 0.09), (cx + dx * r, cy + dy * r), (cx - dy * r * 0.09, cy - dx * r * 0.09)], fill=(255, 250, 232, 235))
        d.ellipse((cx - r * 0.2, cy - r * 0.2, cx + r * 0.2, cy + r * 0.2), fill=(255, 255, 255, 255))
        put += 1
    return im.resize((W, H), Image.LANCZOS)


def moon_at(rgb):  # где луна на картинке: самое большое светло-жёлтое пятно в верхней части (её могут закрывать ветки)
    H, W = rgb.shape[:2]
    hsv = cv2.cvtColor(rgb[: int(H * 0.5)].astype(np.float32), cv2.COLOR_RGB2HSV)
    m = ((hsv[..., 0] > 28) & (hsv[..., 0] < 66) & (hsv[..., 1] > 0.18) & (hsv[..., 1] < 0.8) & (hsv[..., 2] > 0.86)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
    best = None
    for i in range(1, n):
        w, h, area = st[i, cv2.CC_STAT_WIDTH], st[i, cv2.CC_STAT_HEIGHT], st[i, cv2.CC_STAT_AREA]
        if area < W * H * 0.0008 or not 0.55 < w / max(1, h) < 1.8:
            continue
        if best is None or area > best[2]:
            best = (st[i, cv2.CC_STAT_LEFT] + w / 2, st[i, cv2.CC_STAT_TOP] + h / 2, area, max(w, h) / 2)
    return best


def dragon(W, H, cx, cy, size):  # восточный дракон — тёмный силуэт на фоне луны
    S = 4
    im = Image.new('RGBA', (W * S, H * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    ink = (22, 5, 10, 236)
    pts = []
    for k in range(121):  # тело — волна, сходящаяся к хвосту
        t = k / 120
        pts.append((cx + (t - 0.46) * size * 2.3, cy + math.sin(t * math.pi * 2.4 + 0.5) * size * 0.36 * (1 - t * 0.3) - t * size * 0.1))
    for k, (x, y) in enumerate(pts):
        t = k / 120
        r = size * (0.078 * (1 - t) ** 0.8 + 0.008) * (1.1 if t < 0.12 else 1)
        d.ellipse(((x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S), fill=ink)
        if 10 < k < 100 and k % 6 == 0:  # гребень по спине
            nx, ny = pts[k + 1][0] - pts[k - 1][0], pts[k + 1][1] - pts[k - 1][1]
            ln = math.hypot(nx, ny) or 1
            ux, uy = ny / ln, -nx / ln
            d.polygon([((x - nx / ln * r * 0.7) * S, (y - ny / ln * r * 0.7) * S), ((x + nx / ln * r * 0.7) * S, (y + ny / ln * r * 0.7) * S), ((x + ux * r * 2.1) * S, (y + uy * r * 2.1) * S)], fill=ink)
    hx, hy = pts[0]
    r = size * 0.1
    d.polygon([((hx + r * 0.5) * S, (hy - r * 0.9) * S), ((hx - r * 2.4) * S, (hy - r * 0.2) * S), ((hx - r * 2.2) * S, (hy + r * 0.5) * S), ((hx + r * 0.6) * S, (hy + r * 0.9) * S)], fill=ink)  # морда
    for sy in (-1, 1):  # рога и усы
        d.line([((hx + r * 0.2) * S, (hy + sy * r * 0.5) * S), ((hx + r * 2.4) * S, (hy + sy * r * 2.0) * S)], fill=ink, width=int(r * 0.34 * S))
        d.line([((hx - r * 2.0) * S, (hy + sy * r * 0.2) * S), ((hx - r * 3.6) * S, (hy + sy * r * 1.5) * S), ((hx - r * 4.4) * S, (hy + sy * r * 0.9) * S)], fill=ink, width=max(2, int(r * 0.16 * S)), joint='curve')
    for k in (26, 34, 74, 82):  # лапы
        x, y = pts[k]
        d.line([(x * S, y * S), ((x + size * 0.05) * S, (y + size * 0.2) * S), ((x - size * 0.03) * S, (y + size * 0.26) * S)], fill=ink, width=int(size * 0.03 * S), joint='curve')
    return im.resize((W, H), Image.LANCZOS)


def streaks(W, H):  # блики стекла наискось
    S = 2
    im = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(im)
    for x0, w, a in ((0.08, 0.05, 105), (0.2, 0.014, 80), (0.62, 0.035, 85), (0.76, 0.01, 66)):
        d.polygon([(x0 * W * S, 0), ((x0 + w) * W * S, 0), ((x0 + w - 0.42) * W * S, H * S), ((x0 - 0.42) * W * S, H * S)], fill=a)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(W * S * 0.004)).resize((W, H), Image.LANCZOS)).astype(np.float32) / 255


def dress(rgb, kind, seed, src):
    H, W = rgb.shape[:2]
    if kind == 'atlantis':
        deep = (np.linspace(0, 1, H, dtype=np.float32) ** 2.2)[:, None, None] * 0.34  # к низу — темнее и синее
        rgb = rgb * (1 - deep) + np.array([4, 30, 62], np.float32) / 255 * deep
        rgb = screen(rgb, shafts(W, H, seed) * 0.78, (190, 250, 255))
        rgb = over(rgb, fish(W, H, seed + 2, 9))
        return over(rgb, bubbles(W, H, seed + 1, 52))
    if kind == 'dragon':
        m = moon_at(src)
        rgb = over(rgb, glows(W, H, seed, 46, (255, 170, 70), (0.0016, 0.004)))
        if m:
            rgb = over(rgb, dragon(W, H, m[0] - m[3] * 0.1, m[1] + m[3] * 0.05, m[3] * 1.3))
        return rgb
    if kind == 'mirror':
        rgb = screen(rgb, streaks(W, H) * 0.34, (236, 226, 255))
        return over(rgb, flares(W, H, seed, 9, np.ones((H, W), bool)))
    if kind == 'throne':
        dark = lum(rgb) < 0.2
        dark[int(H * 0.72):] = False
        rgb = over(rgb, glows(W, H, seed, 170, (236, 228, 255), (0.0007, 0.002), (0, 1, 0, 0.72), dark))
        return over(rgb, flares(W, H, seed + 3, 7, dark))
    return rgb


def save(rgb, path, q):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(path, 'WEBP', quality=q, method=6)


def make(kind):
    src = SRC[kind]
    flip = kind == 'mirror'
    for folder, q, seed in (('islands', 82, 11), ('battle', 80, 23)):
        im = Image.open(os.path.join(ROOT, folder, src + '.webp')).convert('RGB')
        if flip:
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        orig = np.asarray(im).astype(np.float32) / 255
        rgb = dress(tone(orig, kind), kind, seed, orig)
        save(rgb, os.path.join(OUT, folder, kind + '.webp'), q)
        if folder == 'islands':
            sm = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').resize((384, 216), Image.LANCZOS)
            os.makedirs(os.path.join(OUT, 'islands', 'sm'), exist_ok=True)
            sm.save(os.path.join(OUT, 'islands', 'sm', kind + '.webp'), 'WEBP', quality=80, method=6)
    # подиум: тот же цвет, прозрачность прежняя
    base = Image.open(os.path.join(ROOT, 'battle', src + '-base.webp')).convert('RGBA')
    if flip:
        base = base.transpose(Image.FLIP_LEFT_RIGHT)
    b = np.asarray(base).astype(np.float32) / 255
    out = np.dstack([tone(b[..., :3], kind), b[..., 3]])
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'battle', kind + '-base.webp'), 'WEBP', quality=90, method=6)


def icons():
    """Значки пути: к первым девяти — четыре новых (значок острова-исходника в новом цвете, золотой обод прежний)."""
    p = os.path.join(ROOT, 'visuals', 'islands', 'path-icons.webp')
    atlas = Image.open(p).convert('RGBA')
    assert atlas.height == 96 and atlas.width in (864, 1248), atlas.size
    out = Image.new('RGBA', (96 * 13, 96), (0, 0, 0, 0))
    out.paste(atlas.crop((0, 0, 864, 96)), (0, 0))
    yy, xx = np.mgrid[0:96, 0:96]
    inner = np.clip((37.5 - np.hypot(xx - 47.5, yy - 47.5)) / 1.5, 0, 1).astype(np.float32)[..., None]  # внутри обода
    for k, kind in enumerate(NEW):
        cell = atlas.crop((ORDER.index(SRC[kind]) * 96, 0, ORDER.index(SRC[kind]) * 96 + 96, 96))
        if kind == 'mirror':
            cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
        c = np.asarray(cell).astype(np.float32) / 255
        rgb = c[..., :3] * (1 - inner) + tone(c[..., :3], kind) * inner
        out.paste(Image.fromarray((np.dstack([rgb, c[..., 3]]) * 255 + 0.5).astype(np.uint8), 'RGBA'), ((9 + k) * 96, 0))
    dst = os.path.join(OUT, 'visuals', 'islands', 'path-icons.webp')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    out.save(dst, 'WEBP', quality=92, method=6)


if __name__ == '__main__':
    # 26.11.2026 острова, арены, подиумы и значки 10–13 нарисованы заново (tools/prompts/islands-2026-11-26.md): без папки
    # вывода скрипт затёр бы их временными — теперь только в отдельную папку или с --force
    real = lambda p: os.path.normcase(os.path.realpath(p))  # на Windows регистр в пути не важен
    if (real(OUT) == real(ROOT) or real(OUT).startswith(real(ROOT) + os.sep)) and '--force' not in sys.argv:
        sys.exit('Картинки 10–13 уже нарисованы заново: укажи папку вывода вне public (python tools/island-temp-art.py <папка>) или --force')
    for kind in NEW:
        make(kind)
        print(kind, '<-', SRC[kind])
    icons()
    print('значки пути: 13')
