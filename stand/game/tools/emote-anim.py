"""Живой стикер-эмоция из ролика генератора.

    python tools/emote-anim.py --clip РОЛИК.mp4 --id <эмоция> [--sec 2.6] [--speed 1.5] [--crf 34] [--pad 48,52,48,72] [--sheet лист.jpg]

Ролик — Kling 4.0, image-to-video с одним первым кадром: стикер на ровном зелёном #00FF00 1024×1024, 1:1, 720p, 3 с
(заявки — tools/prompts/emotes-anim.md). Пишет public/visuals/emotes/anim/<эмоция>.avif — анимированный AVIF с прозрачностью
(AV1 сжимает кадры друг через друга: ~100 КБ на стикер; анимированный WebP того же вида — 1,2 МБ):
 1. зелёный фон -> прозрачность: ключ по «зелёности» точки (зелёный канал выше красного и синего), зелень с краёв снимается;
 2. кадр ложится на статичную картинку public/visuals/emotes/<эмоция>.webp точь-в-точь (масштаб и сдвиг — по рамке фигуры
    в первом кадре и в статичной картинке): в игре статичный стикер меняется на живой без скачка. Плотность та же — 256 точек
    на сторону стикера; вокруг — поля --pad (лево, верх, право, низ, в тех же точках) под размах движения и тень;
 3. тень запечена в кадры — та же, что у статичного стикера в CSS (drop-shadow 0 3px 0 тушью и 0 7px 10px #0009 при стикере
    76 px, battle.css: .emo-pop):
    фильтр на картинке, у которой меняются кадры, браузер пересчитывает на каждый кадр;
 4. цвет кадров подгоняется к статичной картинке (по каналам, по первому кадру): видео генератора чуть сдвигает цвета;
 5. --sec — сколько секунд ролика взять; кадры ролика (24 к/с) идут в --speed раз быстрее (1,5 — 36 к/с: всё движение
    на месте, но короче; хозяин игры: «можно покороче анимации сделать, ускорить»). В конце --tail секунд последнего кадра
    и --loop 1: стикер играет один раз и стоит на последней позе, пока уходит (браузер, который число повторов не читает,
    всё равно не успеет начать сначала). Сжатие — ffmpeg libaom-av1, прозрачность отдельным потоком (как требует формат).
Печатает размер файла, насколько первый кадр совпал со статичной картинкой и не упирается ли движение в край полей.
--frames ПАПКА — ещё и кадры PNG (без хвоста): по ним ищется момент действия, под который ставится голос (EMO_VOICE_AT в app.js).
Нужны OpenCV, numpy, Pillow, ffmpeg с libaom-av1."""
import sys, os, argparse, subprocess, tempfile, shutil
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--clip', required=True); ap.add_argument('--id', required=True)
ap.add_argument('--sec', type=float, default=0); ap.add_argument('--crf', type=int, default=34)
ap.add_argument('--pad', default='48,52,48,72'); ap.add_argument('--sheet', default=''); ap.add_argument('--out', default='')
ap.add_argument('--even', action='store_true'); ap.add_argument('--maxhold', type=int, default=3)
ap.add_argument('--speed', type=float, default=1.5); ap.add_argument('--tail', type=float, default=0.4)
ap.add_argument('--loop', type=int, default=1); ap.add_argument('--frames', default='')
a = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
L, T, R, B = [int(v) for v in a.pad.split(',')]
INK = np.array([22, 11, 42], np.float32) / 255  # #160b2a


def key(rgb):
    """rgb float 0..1 -> (rgb без зелени, альфа)"""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.maximum(r, b)
    alpha = 1.0 - np.clip((g - mx - 24 / 255) / (150 / 255), 0, 1)
    dark = (g > mx * 1.6 + 12 / 255) & (g > 60 / 255)
    alpha = np.where(dark, np.minimum(alpha, np.clip(1 - (g - mx) / np.maximum(g, 1e-3), 0, 1)), alpha)
    out = rgb.copy()
    out[..., 1] = np.minimum(g, mx)  # зелёный подмес у края — прижать к большему из R и B
    out[..., 1] = np.where(alpha > 0.999, np.minimum(g, mx + 40 / 255), out[..., 1])
    return out, alpha


def bbox(alpha, lim):
    ys, xs = np.where(alpha > lim)
    return xs.min(), ys.min(), xs.max(), ys.max()


def shift(img, dy):
    out = np.zeros_like(img)
    out[dy:] = img[:img.shape[0] - dy]
    return out


def over(top_rgb, top_a, bot_rgb, bot_a):
    """премультипликации нет на входе: обычное «поверх» с прямой альфой"""
    a = top_a + bot_a * (1 - top_a)
    rgb = (top_rgb * top_a[..., None] + bot_rgb * (bot_a * (1 - top_a))[..., None]) / np.maximum(a, 1e-6)[..., None]
    return rgb, a


static = np.asarray(Image.open(os.path.join(ROOT, 'public/visuals/emotes/%s.webp' % a.id)).convert('RGBA')).astype(np.float32) / 255
sx0, sy0, sx1, sy1 = bbox(static[..., 3], 0.08)

cap = cv2.VideoCapture(a.clip)
fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
frames = []
while True:
    ok, f = cap.read()
    if not ok: break
    frames.append(f[..., ::-1].astype(np.float32) / 255)
# Замирания (--maxhold): генератор между движениями «держит позу» до 9 кадров подряд с полной неподвижностью; на стикере в 2,5 с
# это читается как стоп. Подряд стоящие кадры (шаг < 0,4 из 255 на кадре 96x96) сверх --maxhold выкидываются — движение
# подтягивается, а --sec потом берёт столько секунд от начала.
def tiny(f): return cv2.resize(cv2.cvtColor((f * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY), (96, 96), interpolation=cv2.INTER_AREA).astype(np.float32)


if a.maxhold > 0:
    t_ = [tiny(f) for f in frames]
    keep, run = [frames[0]], 0
    for i in range(1, len(frames)):
        run = run + 1 if float(np.abs(t_[i] - t_[i - 1]).mean()) < 0.4 else 0
        if run <= a.maxhold: keep.append(frames[i])
    cut = len(frames) - len(keep); frames = keep
else:
    cut = 0
if a.sec: frames = frames[:max(2, round(a.sec * fps))]


rgb0, al0 = key(frames[0])
cx0, cy0, cx1, cy1 = bbox(al0, 0.5)
s = ((cx1 - cx0) / (sx1 - sx0) + (cy1 - cy0) / (sy1 - sy0)) / 2  # точек ролика на точку стикера
ox, oy = cx0 - sx0 * s, cy0 - sy0 * s
W, H = 256 + L + R, 256 + T + B
# точка выхода (x, y) <- точка ролика (ox + (x - L) * s, oy + (y - T) * s): сначала уменьшение «по площади», потом сдвиг на доли точки
M = np.float32([[1, 0, -(ox / s - L)], [0, 1, -(oy / s - T)]])


def place(rgb, al):
    pm = np.dstack([rgb * al[..., None], al])  # с премультипликацией — без тёмной каймы при уменьшении
    small = cv2.resize(pm, (round(pm.shape[1] / s), round(pm.shape[0] / s)), interpolation=cv2.INTER_AREA)
    out = cv2.warpAffine(small, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    return np.clip(out, 0, 1)  # с премультипликацией: RGB×альфа, альфа


pms = [place(*key(f)) for f in frames]


# Ровный ход (--even): Kling у коротких роликов с персонажем часто держит каждый рисунок 2–3 кадра, как аниме «через два»,
# и стикер дёргается («ты генишь со стоп-кадрами опять»). Шаг меряется в подвижной части кадра; почти стоящий шаг (меньше
# половины самого большого рядом) — повтор; повторы заменяются промежуточными кадрами по оптическому потоку (DIS, в обе
# стороны) между соседними настоящими рисунками — тот же приём, что --even в tools/motion-raw.py, но уже на вырезанной
# фигуре (с прозрачностью и премультипликацией): на зелёном поле взмах волос размазывался в серую кашу — промежуточный
# кадр смешивал волосы с зелёным, а ключ превращал смесь в серое.
def comp(pm): return pm[..., :3] + 0.5 * (1 - pm[..., 3:4])  # на сером поле — для меры шага и потока


def cadence(pmf):
    g = np.stack([cv2.cvtColor((comp(f) * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY) for f in pmf]).astype(np.float32)
    ac = np.abs(g - np.median(g[::3], axis=0)).mean(axis=0); mv = ac > np.percentile(ac, 80)
    d = np.array([float(np.abs(g[i + 1] - g[i])[mv].mean()) for i in range(len(g) - 1)])
    held = [i for i in range(len(d)) if d[i] < 0.5 * max([d[j] for j in range(max(0, i - 2), min(len(d), i + 3)) if j != i] or [0])]
    return d, held


d_, held = cadence(pms)
held_before = len(held) / max(1, len(d_))
if a.even and held:
    keys = [0] + [i + 1 for i in range(len(d_)) if i not in set(held)]
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    gx, gy = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    gray = {kk: cv2.cvtColor((comp(pms[kk]) * 255).astype(np.uint8), cv2.COLOR_RGB2GRAY) for kk in keys}
    flows = {}

    def mid(p, q, t):
        if (p, q) not in flows: flows[(p, q)] = (dis.calc(gray[p], gray[q], None), dis.calc(gray[q], gray[p], None))
        fa, fb = flows[(p, q)]
        wa = cv2.remap(pms[p], gx - t * fa[..., 0], gy - t * fa[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        wb = cv2.remap(pms[q], gx - (1 - t) * fb[..., 0], gy - (1 - t) * fb[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        return cv2.addWeighted(wa, 1 - t, wb, t, 0)

    out_ = []
    for i in range(len(pms)):
        if i in gray: out_.append(pms[i]); continue
        p = max(kk for kk in keys if kk < i); nx = [kk for kk in keys if kk > i]
        out_.append(mid(p, nx[0], (i - p) / (nx[0] - p)) if nx else pms[i])
    pms = out_
held_after = len(cadence(pms)[1]) / max(1, len(d_))


k = 256 / 76  # точек стикера на точку CSS (стикер в бою — 76 px, --emo-s в battle.css)
res, edge, diff0, gain = [], 0, None, None
for n, pm in enumerate(pms):
    al = np.clip(pm[..., 3], 0, 1)
    rgb = np.clip(pm[..., :3] / np.maximum(al, 1e-6)[..., None], 0, 1)
    if n == 0:  # совпадение первого кадра со статичной картинкой (по видимой части) и подгонка цвета по каналам
        st = np.zeros((H, W, 4), np.float32); st[T:T + 256, L:L + 256] = static
        m = (st[..., 3] > 0.5) | (al > 0.5); mm = (st[..., 3] > 0.9) & (al > 0.9)
        before = float(np.abs(st[..., :3] - rgb)[mm].mean())
        gain = [np.polyfit(rgb[..., c][mm], st[..., c][mm], 1) for c in range(3)]
    rgb = np.clip(np.dstack([rgb[..., c] * gain[c][0] + gain[c][1] for c in range(3)]), 0, 1)
    if n == 0:
        diff0 = float(np.abs(st[..., 3] - al)[m].mean()), before, float(np.abs(st[..., :3] - rgb)[mm].mean())
    x0, y0, x1, y1 = bbox(al, 0.1)
    if x0 <= 1 or y0 <= 1 or x1 >= W - 2 or y1 >= H - 2: edge += 1
    if n == 0: reach = [x0, y0, x1, y1]
    reach = [min(reach[0], x0), min(reach[1], y0), max(reach[2], x1), max(reach[3], y1)]
    # тень 1: копия фигуры тушью на 3 px CSS ниже; тень 2: от всего вместе, на 7 px ниже, размытие 10 px CSS (сигма — половина), 60% чёрного
    s1a = shift(al, round(3 * k))
    rgb1, a1 = over(rgb, al, np.broadcast_to(INK, rgb.shape), s1a)
    s2a = cv2.GaussianBlur(shift(a1, round(7 * k)), (0, 0), 5 * k) * 0.6
    rgb2, a2 = over(rgb1, a1, np.zeros_like(rgb1), s2a)
    res.append(Image.fromarray(np.dstack([np.clip(rgb2 * 255 + .5, 0, 255), np.clip(a2 * 255 + .5, 0, 255)]).astype(np.uint8), 'RGBA'))

out = a.out or os.path.join(ROOT, 'public/visuals/emotes/anim/%s.avif' % a.id)
os.makedirs(os.path.dirname(out), exist_ok=True)
ofps = fps * a.speed  # частота кадров стикера
n_anim = len(res)
tail = max(0, round(a.tail * ofps))  # одинаковые кадры AV1 сжимает почти в ноль
tmp = tempfile.mkdtemp(prefix='emo-')
try:
    for i, im in enumerate(res + [res[-1]] * tail): im.save(os.path.join(tmp, '%03d.png' % i))
    if a.frames:
        os.makedirs(a.frames, exist_ok=True)
        for i in range(n_anim): shutil.copy(os.path.join(tmp, '%03d.png' % i), os.path.join(a.frames, '%03d.png' % i))
    r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '%g' % ofps, '-i', os.path.join(tmp, '%03d.png'),
                        '-filter_complex', '[0:v]format=yuva444p,split[c][a];[a]alphaextract[al]', '-map', '[c]', '-map', '[al]',
                        '-c:v', 'libaom-av1', '-crf', str(a.crf), '-b:v', '0', '-cpu-used', '4', '-row-mt', '1',
                        '-pix_fmt:0', 'yuv420p', '-pix_fmt:1', 'gray', '-loop', str(a.loop), out])
    if r.returncode: sys.exit('ffmpeg не справился')
finally:
    shutil.rmtree(tmp, ignore_errors=True)
print('%s: %dx%d, %d кадров по %g к/с (%.2f с + %.2f с последнего кадра), %d КБ · ролик %.3f точки на точку стикера, сдвиг %.1f, %.1f · первый кадр против статичного: '
      'альфа %.3f, цвет %.3f -> %.3f после подгонки (0..1) · кадров, где фигура у края полей: %d' % (
          out.replace('\\', '/'), W, H, n_anim, ofps, n_anim / ofps, tail / ofps, os.path.getsize(out) // 1024, s, ox, oy, diff0[0], diff0[1], diff0[2], edge))
print('замираний выкинуто: %d кадров · стоящих шагов (повторов): %.0f%%%s' % (cut, 100 * held_before, ' -> %.0f%% после --even' % (100 * held_after) if a.even else (' - выровнять: --even' if held_before > 0.08 else '')))
# размах фигуры за весь ролик относительно стикера 256 (сколько полей нужно с каждой стороны; тень — ещё 8 снизу и ~20 по краям)
print('размах за стикер: слева %d, сверху %d, справа %d, снизу %d' % (L - reach[0], T - reach[1], reach[2] - (L + 255), reach[3] - (T + 255)))
if a.sheet:
    idx = [round(i * (len(res) - 1) / 5) for i in range(6)]
    sheet = Image.new('RGB', (6 * W + 70, 2 * H + 30), (30, 20, 50))
    for j, i in enumerate(idx):
        for row, bg in enumerate([(39, 24, 66), (226, 214, 238)]):
            tile = Image.new('RGBA', (W, H), bg + (255,)); tile.alpha_composite(res[i]); sheet.paste(tile.convert('RGB'), (10 + j * (W + 10), 10 + row * (H + 10)))
    sheet.save(a.sheet, quality=88); print('лист:', a.sheet)
