"""Говорящая проводница (обучение и подсказки, tutorial.js talkTo): из ролика генератора берётся только рот — лента
кадров рта для окна поверх её картинки. Сама картинка не меняется: лицо, глаза и моргание остаются свои.
См. tools/prompts/motion.md, «Говорящая проводница».

    python tools/mascot-talk.py prep <поза> <поле.png>                  крупный кадр (бюст на сером поле 768x768) — в генератор
    python tools/mascot-talk.py <поза> <ролик.mp4> [--work папка] [--map]  записать public/visuals/mascot-<поза>-talk.webp

Позы — POSES (окна рта, глаз и лица в пикселях картинки 512x468). --map — только карта движения (<поза>_activity.png
в --work) с подписанной сеткой: по ней ставить окна новой позы. В конце печатается строка для TALK в tutorial.js
(окно в процентах, кадров, длина) — переписать её туда и поднять ?v= у адреса ленты.

Как собирается:
 1) кадры-повторы генератора (соседние почти одинаковы по всему кадру) выкидываются — иначе рот на месте «замирает»;
 2) ролик ложится на поле одним преобразованием (ORB), цвет — к картинке; голова в ролике гуляет (до 13 px и 3°) —
    каждый кадр выравнивается к первому по лицу без рта и глаз (ECC: поворот и сдвиг) — волосы не в счёт, они колышутся;
 3) в окне рта — сами пиксели ролика, а не «картинка + разница с первым кадром»: у открытого рта на картинке («радуется»)
    разница оставляла бледный контур открытого рта поверх закрытого. Рот ролика сначала точно подгоняется к рту картинки
    (ECC по окну рта, аффинно), кожа — к тону картинки по кольцу у края окна в каждом кадре (было на 3–7 уровней светлее);
 4) речь — от первого до последнего кадра, где рот отличается от картинки, плюс по 4–5 тихих кадров: в них рот плавно
    сходит к картинке; долгая пауза с неподвижным ртом укорачивается до --maxhold кадров (середина выкидывается);
 5) между соседними кадрами — промежуточный по оптическому потоку (DIS) внутри окна: 48 кадров в секунду вместо 24,
    рот не «щёлкает» открытым за один кадр;
 6) лента: окно рта с полями 5 px и мягким краем (альфа — маска окна), кадры слева направо, WebP q85."""
import sys, os, argparse
sys.stdout.reconfigure(encoding='utf-8')
import numpy as np, cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, '..', 'public', 'visuals') + os.sep
BOX = (104, 0, 424, 320)                 # бюст, отправленный в генератор: голова, плечи, рука у лица
F = 768; S = F / (BOX[2] - BOX[0])       # поле 768, масштаб 2.4
POSES = {                                # окна в пикселях картинки 512x468: рот, глаза (не в счёт при выравнивании), лицо без волос
    # 15.11.2026 проводница перерисована в рисовке островов (Nano Banana Pro, с картой Ван-Писа в руке) — окна заново по --map
    'thinking': dict(mouth=(256, 166, 312, 230), eyes=(200, 118, 326, 162), face=(224, 100, 320, 232)),
    'happy': dict(mouth=(234, 168, 304, 234), eyes=(200, 118, 326, 160), face=(212, 100, 322, 236)),
}

def field_of(pose):
    orig = Image.open(PUB + 'mascot-%s.webp' % pose); orig.seek(0); orig = orig.convert('RGBA')
    crop = orig.crop(BOX).convert('RGBa').resize((F, F), Image.LANCZOS).convert('RGBA')
    bg = Image.new('RGBA', (F, F), (128, 128, 128, 255)); bg.alpha_composite(crop)
    return orig, bg.convert('RGB')

if sys.argv[1] == 'prep':
    field_of(sys.argv[2])[1].save(sys.argv[3]); sys.exit()

ap = argparse.ArgumentParser()
ap.add_argument('pose', choices=sorted(POSES)); ap.add_argument('clip')
ap.add_argument('--work', default='')
ap.add_argument('--map', action='store_true')
ap.add_argument('--maxhold', type=int, default=10, help='самая долгая пауза с неподвижным ртом, кадров ролика')
ap.add_argument('--q', type=int, default=85)
a = ap.parse_args()
work = a.work or os.path.dirname(os.path.abspath(a.clip)); os.makedirs(work, exist_ok=True)
P = POSES[a.pose]
orig, field_im = field_of(a.pose)
O = np.asarray(orig).astype(np.float32)
field = np.asarray(field_im).astype(np.float32)

cap = cv2.VideoCapture(a.clip); raw = []
fps = cap.get(cv2.CAP_PROP_FPS) or 24
while True:
    ok, f = cap.read()
    if not ok: break
    raw.append(f)
cap.release()
# 1) повторы генератора (как в tools/motion-loop.py)
gs = [cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA).astype(np.float32) for f in raw]
nd = np.array([float(np.abs(gs[i + 1] - gs[i]).mean()) for i in range(len(gs) - 1)])
dup = [i + 1 for i in range(len(nd)) if nd[i] < 0.4 * float(np.median(nd))]
keep = [i for i in range(len(raw)) if i not in set(dup)]
print('%s: кадров %d (%.0f к/с), повторов выкинуто %d %s' % (a.pose, len(raw), fps, len(dup), dup))
fr = [cv2.cvtColor(cv2.resize(raw[i], (F, F), interpolation=cv2.INTER_CUBIC), cv2.COLOR_BGR2RGB).astype(np.float32) for i in keep]
N = len(fr)

# 2) ролик -> на поле (камера стоит), цвет -> к картинке
orb = cv2.ORB_create(5000)
k1, d1 = orb.detectAndCompute(cv2.cvtColor(field.astype(np.uint8), cv2.COLOR_RGB2GRAY), None)
k2, d2 = orb.detectAndCompute(cv2.cvtColor(fr[0].astype(np.uint8), cv2.COLOR_RGB2GRAY), None)
m = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(d1, d2), key=lambda x: x.distance)[:800]
M0, _ = cv2.estimateAffine2D(np.float32([k1[x.queryIdx].pt for x in m]), np.float32([k2[x.trainIdx].pt for x in m]), method=cv2.RANSAC, ransacReprojThreshold=2.0)
fr = [cv2.warpAffine(f, M0, (F, F), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE) for f in fr]
for c in range(3):
    k_, b0 = np.polyfit(cv2.GaussianBlur(fr[0][..., c], (0, 0), 6).ravel(), cv2.GaussianBlur(field[..., c], (0, 0), 6).ravel(), 1)
    for f in fr: f[..., c] = f[..., c] * k_ + b0
gray = np.stack([cv2.cvtColor(np.clip(f, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32) for f in fr])

if a.map:   # карта движения с сеткой в пикселях картинки — ставить окна новой позы
    act = cv2.GaussianBlur(gray.std(axis=0), (0, 0), 5)
    hm = (np.clip(act / max(np.percentile(act, 99.5), 1e-6), 0, 1) * 255).astype(np.uint8)
    vis = cv2.addWeighted(cv2.cvtColor(field.astype(np.uint8), cv2.COLOR_RGB2BGR), 0.55, cv2.applyColorMap(hm, cv2.COLORMAP_JET), 0.45, 0)
    for x in range(BOX[0] - BOX[0] % 16, BOX[2], 16):
        X = int((x - BOX[0]) * S)
        if X < 0: continue
        cv2.line(vis, (X, 0), (X, F), (255, 255, 255) if x % 64 == 0 else (90, 90, 90), 1)
        if x % 64 == 0: cv2.putText(vis, str(x), (X + 2, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
    for y in range(0, BOX[3], 16):
        Y = int(y * S)
        cv2.line(vis, (0, Y), (F, Y), (255, 255, 255) if y % 64 == 0 else (90, 90, 90), 1)
        if y % 64 == 0: cv2.putText(vis, str(y), (2, Y - 2), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
    cv2.imwrite(os.path.join(work, '%s_activity.png' % a.pose), vis); sys.exit()

def fbox(b):   # окно картинки 512 -> окно поля 768
    return (int((b[0] - BOX[0]) * S), int((b[1] - BOX[1]) * S), int((b[2] - BOX[0]) * S), int((b[3] - BOX[1]) * S))
mouth, eyes, face = fbox(P['mouth']), fbox(P['eyes']), fbox(P['face'])
crit = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5)
roi = np.zeros((F, F), np.uint8); roi[face[1]:face[3], face[0]:face[2]] = 255
roi[max(0, mouth[1] - 20):mouth[3] + 20, max(0, mouth[0] - 20):mouth[2] + 20] = 0
roi[eyes[1]:eyes[3], eyes[0]:eyes[2]] = 0
ref = cv2.GaussianBlur(gray[0], (0, 0), 1.5)
al = [fr[0]]; mv = []
for i in range(1, N):
    W = np.eye(2, 3, dtype=np.float32)
    try:
        _, W = cv2.findTransformECC(ref, cv2.GaussianBlur(gray[i], (0, 0), 1.5), W, cv2.MOTION_EUCLIDEAN, crit, roi, 5)
    except cv2.error:
        pass
    mv.append((float(W[0, 2]), float(W[1, 2]), float(np.degrees(np.arctan2(W[1, 0], W[0, 0])))))
    al.append(cv2.warpAffine(fr[i], W, (F, F), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE))
mv = np.array(mv)
print('  голова в ролике гуляет: сдвиг до %.1f px картинки, поворот до %.2f° — выровнено по лицу' % (np.abs(mv[:, :2]).max() / S, np.abs(mv[:, 2]).max()))

# 4) где говорит: рот отличается от первого кадра (= картинки); долгие паузы короче
mask = np.zeros((F, F), np.float32); mask[mouth[1]:mouth[3], mouth[0]:mouth[2]] = 1; mask = cv2.GaussianBlur(mask, (0, 0), 7)
D = [(al[i] - al[0])[mouth[1]:mouth[3], mouth[0]:mouth[2]] for i in range(N)]
mo = np.array([float(np.abs(d).mean()) for d in D])
on = np.where(mo > 0.25 * mo.max())[0]
K = 4
s0, s1 = max(0, int(on[0]) - K), min(N - 1, int(on[-1]) + K + 1)
ch = np.array([float(np.abs(D[i + 1] - D[i]).mean()) for i in range(N - 1)])
thr = 2.2 * float(np.percentile(ch, 25))      # пауза — смена рта не больше шума ролика
cut = set(); i = int(on[0])
while i < int(on[-1]):
    j = i
    while j < int(on[-1]) and ch[j] < thr: j += 1
    if j - i > a.maxhold:
        h = a.maxhold // 2
        cut |= set(range(i + h + 1, j - h))
    i = j + 1
seq = [i for i in range(s0, s1 + 1) if i not in cut]
print('  говорит с кадра %d по %d из %d%s' % (s0, s1, N, ', пауза укорочена на %d кадров' % len(cut) if cut else ''))
ramp = np.ones(len(seq), np.float32)
pre, post = int(on[0]) - s0, s1 - int(on[-1])
for j in range(pre): ramp[j] = (j + 1) / (pre + 1)
for j in range(post): ramp[-1 - j] = (j + 1) / (post + 1)

# 3) рот ролика -> к рту картинки; кожа -> к тону картинки
mw = (max(0, mouth[0] - 40), max(0, mouth[1] - 40), min(F, mouth[2] + 40), min(F, mouth[3] + 40))
def gwin(img): return cv2.GaussianBlur(cv2.cvtColor(np.clip(img, 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32), (0, 0), 1.2)
Wm = np.eye(2, 3, dtype=np.float32)
try:
    _, Wm = cv2.findTransformECC(gwin(field)[mw[1]:mw[3], mw[0]:mw[2]], gwin(al[0])[mw[1]:mw[3], mw[0]:mw[2]], Wm, cv2.MOTION_AFFINE, crit, None, 3)
except cv2.error as e:
    print('  подгонка рта не сошлась:', e)
T = np.array([[1, 0, -mw[0]], [0, 1, -mw[1]], [0, 0, 1]], np.float32)
Wfull = (np.linalg.inv(T) @ np.vstack([Wm, [0, 0, 1]]) @ T)[:2]
W0, H0 = BOX[2] - BOX[0], BOX[3] - BOX[1]
Mo = cv2.resize(mask, (W0, H0), interpolation=cv2.INTER_AREA)
x0_, y0_, x1_, y1_ = P['mouth'][0] - BOX[0], P['mouth'][1] - BOX[1], P['mouth'][2] - BOX[0], P['mouth'][3] - BOX[1]
ring = np.zeros((H0, W0), bool); ring[y0_ - 1:y1_ + 1, x0_ - 1:x1_ + 1] = True; ring[y0_ + 5:y1_ - 5, x0_ + 5:x1_ - 5] = False
Ocrop = O[BOX[1]:BOX[3], BOX[0]:BOX[2], :3]
def frame_at(i, r):
    small = cv2.resize(cv2.warpAffine(al[i], Wfull, (F, F), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), (W0, H0), interpolation=cv2.INTER_AREA)
    small = small - np.median((small - Ocrop)[ring], axis=0)
    out = O.copy(); mm = (Mo * r)[..., None]
    out[BOX[1]:BOX[3], BOX[0]:BOX[2], :3] = Ocrop * (1 - mm) + small * mm
    return np.clip(out, 0, 255)
frames = [frame_at(i, r) for i, r in zip(seq, ramp)]
mb = P['mouth']
print('  рот ролика против картинки на входе / выходе: %.1f / %.1f (0 — одно и то же)' % tuple(
    float(np.abs(frame_at(i, 1.0)[mb[1]:mb[3], mb[0]:mb[2], :3] - O[mb[1]:mb[3], mb[0]:mb[2], :3]).mean()) for i in (seq[0], seq[-1])))

# 5) промежуточные кадры по оптическому потоку внутри окна
x0, y0, x1, y1 = mb[0] - 6, mb[1] - 6, mb[2] + 6, mb[3] + 6
dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
out2 = []
for j in range(len(frames) - 1):
    A_, B_ = frames[j], frames[j + 1]
    mid = A_.copy(); mid[..., :3] = (A_[..., :3] + B_[..., :3]) / 2
    pa = A_[y0:y1, x0:x1, :3]; pb_ = B_[y0:y1, x0:x1, :3]
    ga = cv2.cvtColor(pa.astype(np.uint8), cv2.COLOR_RGB2GRAY); gb = cv2.cvtColor(pb_.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    fab = dis.calc(ga, gb, None); fba = dis.calc(gb, ga, None)
    hh, ww = ga.shape; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32)
    wa = cv2.remap(pa, xx - 0.5 * fab[..., 0], yy - 0.5 * fab[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wb = cv2.remap(pb_, xx - 0.5 * fba[..., 0], yy - 0.5 * fba[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mid[y0:y1, x0:x1, :3] = (wa + wb) / 2
    out2 += [A_, mid]
out2.append(frames[-1]); frames = out2
step = 1000 / fps / 2
dd = np.array([float(np.abs(frames[j + 1][mb[1]:mb[3], mb[0]:mb[2], :3] - frames[j][mb[1]:mb[3], mb[0]:mb[2], :3]).mean()) for j in range(len(frames) - 1)])
inner = dd[pre * 2: len(dd) - post * 2]
print('  смена во рту между кадрами: медиана %.2f, макс %.2f; кадров без смены посреди речи: %d из %d' % (np.median(inner), dd.max(), int((inner < 0.15 * np.median(inner)).sum()), len(inner)))

# 6) лента
pb = (max(0, mb[0] - 5), max(0, mb[1] - 5), min(512, mb[2] + 5), min(468, mb[3] + 5))
pw, ph = pb[2] - pb[0], pb[3] - pb[1]
alpha = (np.clip(Mo[pb[1] - BOX[1]:pb[3] - BOX[1], pb[0] - BOX[0]:pb[2] - BOX[0]], 0, 1) * 255).astype(np.uint8)
strip = Image.new('RGBA', (pw * len(frames), ph))
for k, f in enumerate(frames):
    strip.paste(Image.fromarray(np.dstack([f[pb[1]:pb[3], pb[0]:pb[2], :3].astype(np.uint8), alpha]), 'RGBA'), (k * pw, 0))
out = PUB + 'mascot-%s-talk.webp' % a.pose
strip.save(out, 'WEBP', quality=a.q, method=6, alpha_quality=100)
print('  %s: %d кадров по %dx%d, %d КБ' % (os.path.normpath(out), len(frames), pw, ph, os.path.getsize(out) // 1024))
print("  в TALK (tutorial.js):  %s: { box: [%.3f, %.3f, %.3f, %.3f], n: %d, ms: %d }," % (
    a.pose, pb[0] / 512 * 100, pb[1] / 468 * 100, pw / 512 * 100, ph / 468 * 100, len(frames), round(len(frames) * step)))
# просмотр: лицо крупно (x3) — ролик и лист
fx_ = (max(0, mb[0] - 70), max(0, mb[1] - 110), min(512, mb[2] + 70), min(468, mb[3] + 50))
vw = cv2.VideoWriter(os.path.join(work, '%s_talk_face.mp4' % a.pose), cv2.VideoWriter_fourcc(*'mp4v'), 1000 / step, ((fx_[2] - fx_[0]) * 3, (fx_[3] - fx_[1]) * 3))
for f in frames:
    t = Image.new('RGB', orig.size, (58, 42, 85)); im = Image.fromarray(f.astype(np.uint8), 'RGBA'); t.paste(im, (0, 0), im)
    vw.write(cv2.cvtColor(np.asarray(t.crop(fx_).resize(((fx_[2] - fx_[0]) * 3, (fx_[3] - fx_[1]) * 3), Image.LANCZOS)), cv2.COLOR_RGB2BGR))
vw.release()
