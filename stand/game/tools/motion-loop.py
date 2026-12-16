"""Ролик-петля из картинки игры и ролика генератора: картинка стоит неподвижно, из ролика берётся только движение.

    python tools/motion-loop.py --still КАРТИНКА --clip РОЛИК.mp4 --out ВЫХОД.mp4 [--frames ПАПКА_PNG] [--zones ФАЙЛ.json --zone ИМЯ]
                           [--size ШxВ] [--crf 24] [--fade 14] [--bestloop] [--derain] [--keepdup]
                           [--k 6] [--tau 5] [--a0 4] [--a1 8] [--slow 1] [--nofast]

 0) кадры-повторы выкидываются: генератор раз в 16-28 кадров выдаёт почти тот же кадр, и движение на этом месте
    замирает («дождь стопается»); --keepdup - оставить как есть. --derain - стереть с картинки нарисованные струи дождя
    (они стоят на месте, и рядом с летящими из ролика кажется, что дождь замер);
 1) кадры ролика совмещаются с картинкой (ORB + RANSAC по первому кадру), цвета подгоняются по каждому каналу;
 2) быстрое (лепестки, дождь, блики, моргание): кадр минус его же медиана по времени за 2k+1 кадров; медленное смещение
    рисунка («дышат» дома, качаются ветки - на телефоне это тряска) туда не попадает. Что повторяется на одном месте
    постоянно (трепет листьев) - гасится (a0..a1);
 3) медленное и крупное (свет, сияние): сильно размытый кадр минус сильно размытая медиана всего ролика;
 4) зоны (--zones файл, --zone имя в нём: {"zones": [[[x, y], ...], ...], "holes": [...]} в долях кадра; готовые -
    tools/prompts/motion-zones.json): внутри них ролик идёт как есть (вода, персонаж), мелкие детали возвращаются
    из картинки там, где кадр на неё похож;
 5) петля замыкается наплывом --fade кадров; --bestloop (для персонажа: машет рукой) - сначала ищется пара почти
    одинаковых кадров в начале и конце, ролик режется по ним, наплыв короткий; H.264, 24 к/с, без звука.
--frames - кадры после увеличения (Topaz x2) вместо кадров самого ролика; --size - размер выхода (по умолчанию как у картинки,
чётный). Рядом с выходом кладутся <имя>_act.jpg (где что движется) и <имя>_check.jpg (картинка | кадр | разница x4)."""
import sys, os, json, subprocess, shutil, argparse
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--still', required=True); ap.add_argument('--clip', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--frames'); ap.add_argument('--zones'); ap.add_argument('--zone'); ap.add_argument('--size')
ap.add_argument('--crf', default='24'); ap.add_argument('--fade', type=int, default=14)
ap.add_argument('--k', type=int, default=6); ap.add_argument('--tau', type=float, default=5)
ap.add_argument('--a0', type=float, default=4); ap.add_argument('--a1', type=float, default=8)
ap.add_argument('--slow', type=float, default=1); ap.add_argument('--nofast', action='store_true')
ap.add_argument('--bestloop', action='store_true')
ap.add_argument('--keepdup', action='store_true')
ap.add_argument('--derain', action='store_true')
a = ap.parse_args()
name = os.path.splitext(os.path.basename(a.out))[0]
odir = os.path.dirname(os.path.abspath(a.out))
LUM = np.array([0.299, 0.587, 0.114], dtype=np.float32)

st_im = Image.open(a.still).convert('RGB')
if a.size: W, H = [int(v) for v in a.size.split('x')]
else: W, H = st_im.width + st_im.width % 2, st_im.height + st_im.height % 2
if st_im.size != (W, H): st_im = st_im.resize((W, H), Image.LANCZOS)
still = np.asarray(st_im)
if a.derain:
    # на картинке нарисованы струи дождя - они стоят на месте, и рядом с летящими из ролика кажется, что дождь замер.
    # Нарисованные струи (тонкие светлые вытянутые штрихи) стираются с картинки, остаётся только дождь из ролика.
    lum = cv2.cvtColor(still, cv2.COLOR_RGB2GRAY)
    top = cv2.morphologyEx(lum, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n_, lab_, stats_, _ = cv2.connectedComponentsWithStats((top > 11).astype(np.uint8), connectivity=8)
    rain = np.zeros(lum.shape, np.uint8)
    cnt = 0
    for k_ in range(1, n_):
        ar_ = stats_[k_, cv2.CC_STAT_AREA]
        if ar_ < 8 or ar_ > 400: continue
        x_, y_, w_, h_ = stats_[k_, cv2.CC_STAT_LEFT], stats_[k_, cv2.CC_STAT_TOP], stats_[k_, cv2.CC_STAT_WIDTH], stats_[k_, cv2.CC_STAT_HEIGHT]
        ys_, xs_ = np.nonzero(lab_[y_:y_ + h_, x_:x_ + w_] == k_)
        pts = np.stack([xs_, ys_], 1).astype(np.float32)
        ev, evec = np.linalg.eigh(np.cov((pts - pts.mean(0)).T) + np.eye(2) * 1e-3)
        major, minor = 4 * np.sqrt(ev[1]), 4 * np.sqrt(ev[0])              # длина и толщина штриха
        steep = abs(evec[1, 1]) > 0.8                                        # почти вертикальный (струи падают круто)
        if major >= 9 and major >= 3.2 * minor and steep:                   # вытянутый штрих, а не пятно и не точка скринтона
            rain[lab_ == k_] = 255; cnt += 1
    rain = cv2.dilate(rain, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    still = cv2.inpaint(still, rain, 4, cv2.INPAINT_TELEA)
    print('%s: стёрто нарисованных струй дождя: %d (%.1f%% кадра)' % (name, cnt, 100 * float((rain > 0).mean())))
    Image.fromarray(still).save(os.path.join(odir, name + '_base.jpg'), quality=92)
st = still.astype(np.float32)

# кадры ролика (как есть) и, если даны, увеличенные
cap = cv2.VideoCapture(a.clip); raw = []
while True:
    ok, f = cap.read()
    if not ok: break
    raw.append(f)
cap.release()
# генератор время от времени повторяет кадр (соседние почти одинаковы - раз в 16-28 кадров): движение на этом месте
# замирает на долю секунды («дождь стопается»). Такие повторы выкидываются - остальное идёт без запинок.
gs = [cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA).astype(np.float32) for f in raw]
nd = np.array([float(np.abs(gs[i + 1] - gs[i]).mean()) for i in range(len(gs) - 1)])
dup = [i + 1 for i in range(len(nd)) if nd[i] < 0.4 * float(np.median(nd))] if not a.keepdup else []
keep_idx = [i for i in range(len(raw)) if i not in set(dup)]
print('%s: кадров %d, повторов выкинуто %d %s' % (name, len(raw), len(dup), dup))
# скорость движения прежняя: кадров стало меньше - частота кадров ролика во столько же раз ниже (обычно 18-23 к/с)
FPS = 24.0 * len(keep_idx) / len(raw)
raw = [raw[i] for i in keep_idx]
N = len(raw)
if a.frames:
    files = sorted(f for f in os.listdir(a.frames) if f.endswith('.png'))
    assert len(files) == len(keep_idx) + len(dup), (len(files), len(keep_idx) + len(dup))
    big = [cv2.imread(os.path.join(a.frames, files[i]), cv2.IMREAD_COLOR) for i in keep_idx]
    scale = big[0].shape[1] / raw[0].shape[1]
else:
    big, scale = raw, 1.0

# 1) совмещение: картинка -> первый кадр ролика
orb = cv2.ORB_create(5000)
ks, ds = orb.detectAndCompute(cv2.cvtColor(still, cv2.COLOR_RGB2GRAY), None)
kf, df = orb.detectAndCompute(cv2.cvtColor(raw[0], cv2.COLOR_BGR2GRAY), None)
m = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(ds, df), key=lambda x: x.distance)[:800]
pa = np.float32([ks[x.queryIdx].pt for x in m]); pb = np.float32([kf[x.trainIdx].pt for x in m])
M, inl = cv2.estimateAffine2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=2.0)
print('%s: совмещение по %d точкам · масштаб x %.4f y %.4f · сдвиг %.1f %.1f' % (name, int(inl.sum()), M[0, 0], M[1, 1], M[0, 2], M[1, 2]))
Mb = M * scale
def fit(f):
    if scale > 1.5:   # кадры после увеличения: рисуем вдвое крупнее цели и уменьшаем усреднением - без ряби
        S2 = np.vstack([Mb, [0, 0, 1]]) @ np.array([[0.5, 0, 0], [0, 0.5, 0], [0, 0, 1]])
        return cv2.resize(cv2.warpAffine(f, S2[:2], (W * 2, H * 2), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), (W, H), interpolation=cv2.INTER_AREA)
    return cv2.warpAffine(f, Mb, (W, H), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
fr = np.stack([cv2.cvtColor(fit(f), cv2.COLOR_BGR2RGB).astype(np.float32) for f in big])
del big, raw
# цвета: подгонка первого кадра к картинке
for c in range(3):
    x = cv2.GaussianBlur(fr[0, ..., c], (0, 0), 6).ravel(); y = cv2.GaussianBlur(st[..., c], (0, 0), 6).ravel()
    k_, b0 = np.polyfit(x, y, 1)
    fr[..., c] = fr[..., c] * k_ + b0
fr = np.clip(fr, 0, 255)

# зоны
Mw = np.zeros((H, W), np.float32)
if a.zones:
    z = json.load(open(a.zones, encoding='utf-8'))
    if a.zone: z = z[a.zone]
    for poly in z.get('zones', []): cv2.fillPoly(Mw, [np.array([(round(x * W), round(y * H)) for x, y in poly], np.int32)], 1.0)
    for poly in z.get('holes', []): cv2.fillPoly(Mw, [np.array([(round(x * W), round(y * H)) for x, y in poly], np.int32)], 0.0)
    Mw = cv2.GaussianBlur(Mw, (0, 0), float(z.get('feather', 6)))
Mw = Mw[..., None]

# 2) быстрое
u8 = np.clip(fr + 0.5, 0, 255).astype(np.uint8)
SIG = 9.0
ref_lo = cv2.GaussianBlur(np.median(u8[::2], axis=0).astype(np.float32), (0, 0), SIG)
fast = np.zeros_like(fr)
act = np.zeros((H, W), np.float32)
if not a.nofast:
    for i in range(N):
        idx = [min(max(j, 0), N - 1) for j in range(i - a.k, i + a.k + 1)]
        d_ = fr[i] - np.median(u8[idx], axis=0).astype(np.float32)
        mag = np.abs(d_).max(axis=2, keepdims=True)
        fast[i] = d_ * np.clip((mag - a.tau) / a.tau, 0, 1)
        act += np.abs(fast[i]).max(axis=2)
    act /= N
keep = (1 - np.clip((cv2.GaussianBlur(act, (0, 0), 3) - a.a0) / (a.a1 - a.a0), 0, 1))[..., None]
print('  быстрого в среднем %.2f из 255 на точку · погашено как дрожь на месте %.1f%% кадра · зоны %.0f%% кадра' % (float(act.mean()), 100 * float((keep < 0.5).mean()), 100 * float(Mw.mean())))
Image.fromarray(np.clip(act * 12, 0, 255).astype(np.uint8)).save(os.path.join(odir, name + '_act.jpg'), quality=85)
def lp(x, s): return cv2.GaussianBlur(x, (0, 0), s)
st_hi = st - lp(st, 1.6); st_l3 = lp(st @ LUM, 3.0)
comp = np.empty_like(fr)
for i in range(N):
    f = fr[i]
    o = st + fast[i] * keep + (lp(f, SIG) - ref_lo) * a.slow
    if Mw.max() > 0:
        lo_ = lp(f, 1.6)
        g = np.exp(-(np.abs(lp(f @ LUM, 3.0) - st_l3) / 22.0) ** 2)[..., None]
        o = o * (1 - Mw) + (lo_ + g * st_hi + (1 - g) * (f - lo_)) * Mw
    comp[i] = np.clip(o, 0, 255)
del fast

# 5) петля
X = a.fade
if a.bestloop:
    # у персонажа (машет рукой) наплыв двоит руку: ищем пару кадров «начало - конец», которые почти совпадают,
    # режем ролик по ним и замыкаем коротким наплывом
    small = [cv2.resize(c, (W // 4, H // 4), interpolation=cv2.INTER_AREA) for c in comp]
    best = (1e9, 0, N - 1)
    for s_ in range(0, min(40, N // 3)):
        for e_ in range(N - min(40, N // 3), N):
            d_ = float(np.abs(small[s_] - small[e_]).mean())
            if e_ - s_ >= 56 and d_ < best[0]: best = (d_, s_, e_)
    print('  лучшая пара для петли: кадры %d и %d (разница %.2f)' % (best[1], best[2], best[0]))
    comp = comp[best[1]:best[2] + 1]; N = len(comp); X = min(X, 6)
res = []
for i in range(N - X):
    if i < X:
        t = (i + 1) / (X + 1); t = t * t * (3 - 2 * t)
        res.append(comp[N - X + i] * (1 - t) + comp[i] * t)
    else: res.append(comp[i])
dd = lambda p, q: float(np.abs(p - q).mean())
print('  петля %d кадров, %.1f к/с (%.2f с) · шов %.2f при обычной разнице соседних %.2f' % (len(res), FPS, len(res) / FPS, dd(res[-1], res[0]), float(np.mean([dd(res[i], res[i + 1]) for i in range(len(res) // 4, len(res) // 2)]))))
tmp = os.path.join(odir, name + '_o'); shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
for i, r in enumerate(res): Image.fromarray(np.clip(r + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(tmp, '%04d.png' % (i + 1)))
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '%.3f' % FPS, '-i', os.path.join(tmp, '%04d.png'), '-c:v', 'libx264', '-preset', 'veryslow',
                '-crf', a.crf, '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', a.out], check=True)
print('  %s: %d КБ' % (a.out, os.path.getsize(a.out) // 1024))
mid = np.clip(res[len(res) // 2], 0, 255)
chk = np.hstack([st, mid, np.clip(np.abs(mid - st) * 4, 0, 255)]).astype(np.uint8)
Image.fromarray(chk).resize((chk.shape[1] * 2 // 3, chk.shape[0] * 2 // 3), Image.LANCZOS).save(os.path.join(odir, name + '_check.jpg'), quality=85)
shutil.rmtree(tmp)
