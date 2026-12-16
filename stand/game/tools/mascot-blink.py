"""Моргание проводницы: из ролика генератора берётся только то, что меняется в глазах, и вшивается в её картинку
как анимированный WebP - первый кадр сама картинка (держится несколько секунд), дальше короткая серия кадров моргания.
Остальное в картинке не двигается вовсе. См. tools/prompts/motion.md.

    python tools/mascot-blink.py prep <поза> <поле.png>              картинка на сером поле 768x768 - её отправлять в генератор
    python tools/mascot-blink.py <поза> <ролик.mp4> [пауза, мс = 3600]  записать public/visuals/mascot-<поза>.webp (и sm, если есть)

Позы: thinking, welcome, empty, offline (у happy глаза закрыты - моргать нечем). Уменьшенные копии visuals/sm/ пишутся
здесь же: tools/thumbs.py сделал бы из анимированной картинки неподвижную."""
import sys, os
import numpy as np, cv2
from PIL import Image

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'visuals') + os.sep
C = 768
def field(pose):
    """Картинка проводницы на сером поле: ширина 720, низ у нижнего края."""
    orig = Image.open(PUB + 'mascot-%s.webp' % pose)
    orig.seek(0); orig = orig.convert('RGBA')
    k = 720 / orig.width
    im = orig.convert('RGBa').resize((720, round(orig.height * k)), Image.LANCZOS).convert('RGBA')
    bg = Image.new('RGBA', (C, C), (128, 128, 128, 255)); bg.alpha_composite(im, (24, C - im.height))
    return orig, bg.convert('RGB'), k, 24, C - im.height
if sys.argv[1] == 'prep':
    field(sys.argv[2])[1].save(sys.argv[3]); sys.exit()
pose, clip = sys.argv[1], sys.argv[2]
pause = int(sys.argv[3]) if len(sys.argv) > 3 else 3600
d = os.path.dirname(os.path.abspath(clip))
orig, canvas_im, K, OX, OY = field(pose)
canvas = np.asarray(canvas_im).astype(np.float32)

cap = cv2.VideoCapture(clip); raw = []
while True:
    ok, f = cap.read()
    if not ok: break
    raw.append(cv2.resize(f, (C, C), interpolation=cv2.INTER_CUBIC))
cap.release()
N = len(raw)
orb = cv2.ORB_create(5000)
g0 = cv2.cvtColor(canvas.astype(np.uint8), cv2.COLOR_RGB2GRAY)
ks, ds = orb.detectAndCompute(g0, None); kf, df = orb.detectAndCompute(cv2.cvtColor(raw[0], cv2.COLOR_BGR2GRAY), None)
m = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(ds, df), key=lambda x: x.distance)[:800]
M, inl = cv2.estimateAffine2D(np.float32([ks[x.queryIdx].pt for x in m]), np.float32([kf[x.trainIdx].pt for x in m]), method=cv2.RANSAC, ransacReprojThreshold=2.0)
fr = np.stack([cv2.cvtColor(cv2.warpAffine(f, M, (C, C), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), cv2.COLOR_BGR2RGB).astype(np.float32) for f in raw])
for c in range(3):
    k_, b0 = np.polyfit(cv2.GaussianBlur(fr[0, ..., c], (0, 0), 6).ravel(), cv2.GaussianBlur(canvas[..., c], (0, 0), 6).ravel(), 1)
    fr[..., c] = fr[..., c] * k_ + b0
fr = np.clip(fr, 0, 255)
u8 = fr.astype(np.uint8)
# быстрое: кадр минус медиана за +-6 кадров
fast = np.zeros_like(fr)
for i in range(N):
    idx = [min(max(j, 0), N - 1) for j in range(i - 6, i + 7)]
    dd = fr[i] - np.median(u8[idx], axis=0).astype(np.float32)
    mag = np.abs(dd).max(axis=2, keepdims=True)
    fast[i] = dd * np.clip((mag - 6) / 6, 0, 1)
mag = np.abs(fast).max(axis=3)                      # N x C x C
act = mag.mean(axis=0)
# глаза: самое подвижное место в верхней половине картинки
head = np.zeros((C, C), bool); head[OY:OY + int(orig.height * K * 0.62), OX:OX + int(orig.width * K)] = True
blur = cv2.GaussianBlur(np.where(head, act, 0).astype(np.float32), (0, 0), 6)
thr = max(1.2, float(blur.max()) * 0.35)
n, lab, stats, _ = cv2.connectedComponentsWithStats((blur > thr).astype(np.uint8), connectivity=8)
comps = sorted(range(1, n), key=lambda k: -stats[k, cv2.CC_STAT_AREA])[:2]
assert comps, 'не нашёл, где моргает'
x0 = min(stats[k, cv2.CC_STAT_LEFT] for k in comps); y0 = min(stats[k, cv2.CC_STAT_TOP] for k in comps)
x1 = max(stats[k, cv2.CC_STAT_LEFT] + stats[k, cv2.CC_STAT_WIDTH] for k in comps); y1 = max(stats[k, cv2.CC_STAT_TOP] + stats[k, cv2.CC_STAT_HEIGHT] for k in comps)
P = 10
x0, y0, x1, y1 = max(0, x0 - P), max(0, y0 - P), min(C, x1 + P), min(C, y1 + P)
en = mag[:, y0:y1, x0:x1].mean(axis=(1, 2))
peak = int(np.argmax(en)); lim = en[peak] * 0.18
a_ = peak
while a_ > 0 and en[a_ - 1] > lim: a_ -= 1
b_ = peak
while b_ < N - 1 and en[b_ + 1] > lim: b_ += 1
print('%s: глаза на поле %d..%d x %d..%d · моргание - кадры %d..%d (пик %d, сила %.1f) · по кадрам: %s' % (pose, x0, x1, y0, y1, a_, b_, peak, en[peak], ' '.join('%.0f' % v for v in en)))
# мягкая маска по краю окна глаз
soft = np.zeros((C, C), np.float32); soft[y0 + 4:y1 - 4, x0 + 4:x1 - 4] = 1; soft = cv2.GaussianBlur(soft, (0, 0), 3)[..., None]
frames = [orig]
for i in range(a_, b_ + 1):
    full = np.clip(canvas + fast[i] * soft, 0, 255).astype(np.uint8)
    part = Image.fromarray(full).crop((OX, OY, OX + round(orig.width * K), OY + round(orig.height * K))).resize(orig.size, Image.LANCZOS)
    fr_ = orig.copy()
    bx = (int((x0 - OX) / K), int((y0 - OY) / K), int(np.ceil((x1 - OX) / K)), int(np.ceil((y1 - OY) / K)))
    patch = part.crop(bx).convert('RGBA'); patch.putalpha(orig.crop(bx).getchannel('A'))
    fr_.paste(patch, bx[:2])
    frames.append(fr_)
dur = [pause] + [42] * (len(frames) - 1)
big_was = os.path.getsize(PUB + 'mascot-%s.webp' % pose)
out = PUB + 'mascot-%s.webp' % pose
frames[0].save(out, 'WEBP', save_all=True, append_images=frames[1:], duration=dur, loop=0, quality=90, method=6, minimize_size=True)
print('  %s: %d кадров, %d КБ (была картинка %d КБ)' % (out, len(frames), os.path.getsize(out) // 1024, big_was // 1024))
sm = PUB + 'sm/mascot-%s.webp' % pose
if os.path.exists(sm):
    sw, sh = Image.open(sm).size; sm_was = os.path.getsize(sm)
    small = [f.convert('RGBa').resize((sw, sh), Image.LANCZOS).convert('RGBA') for f in frames]
    small[0].save(sm, 'WEBP', save_all=True, append_images=small[1:], duration=dur, loop=0, quality=88, method=6, minimize_size=True)
    print('  уменьшенная копия %dx%d: %d КБ (была %d КБ)' % (sw, sh, os.path.getsize(sm) // 1024, sm_was // 1024))
# лист: лицо во всех кадрам моргания
fx0, fy0, fx1, fy1 = max(0, bx[0] - 60), max(0, bx[1] - 60), min(orig.width, bx[2] + 60), min(orig.height, bx[3] + 60)
tiles = [f.crop((fx0, fy0, fx1, fy1)) for f in frames]
sheet = Image.new('RGB', (tiles[0].width * len(tiles), tiles[0].height), (58, 42, 85))
for k, t in enumerate(tiles): sheet.paste(t, (k * tiles[0].width, 0), t)
sheet.save('%s/%s_blink.jpg' % (d, pose), quality=90)
