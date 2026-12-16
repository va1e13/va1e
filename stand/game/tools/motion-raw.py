"""Исходный ролик генератора на месте картинки игры — весь кадр идёт из ролика как есть, петля замыкается наплывом.

    python tools/motion-raw.py --still КАРТИНКА --clip РОЛИК.mp4 --out ВЫХОД.mp4
                              [--region x0,y0,x1,y1] [--fade 12] [--skip N] [--even] [--crf 26] [--edge 16] [--noalign] [--notone]
                              [--keep МАСКА.png]

--keep (27.11.2026): где маска белая, во всех кадрах стоит картинка — только для того, что генератор дорисовал или увёл не туда
(круги-капли на спокойном озере Зазеркалья, облачная гряда трона, которую он возвращал наплывом посреди ролика); всё остальное —
по-прежнему ролик целиком. Вклейка до сжатия: второе пережатие готовой петли сдвигало цвет на ~2 уровня и «обновляло»
неподвижные места на стыке.

Хозяин игры, 15.11.2026: «давай для арен оставим исходные видосы килинга, а не твои обрезки». tools/motion-live.py берёт
из ролика только то, что движется, остальное оставляет картинкой, а сам ролик укорачивает до лучшей петли. Здесь ролик
не разбирается: движется всё, что двигал генератор, — и пол, и блики, и то, что он дорисовал сам. В тот же день так же
собраны острова на арене («поставь на острова исходные видосы килинга, а не твои обрезки»): ролик острова снят со всей
картинки 1280×720, --region ему не нужен.

Что всё-таки делается (движение это не меняет):
 1) ролик ставится на своё место на картинке (--region — доли картинки, если он снят с её части: арена боя снимается с
    середины 9:16, а картинка 2:3 — по бокам остаётся сама картинка) и один раз на весь ролик совмещается с ней по
    неподвижному рисунку: сдвиг и масштаб считаются по медиане кадров (--noalign — не надо). Камера ролика, если она
    ходит, ходит и здесь;
 2) общий тон ролика один раз на весь ролик подгоняется к картинке (--notone — не надо): ролик проявляется поверх
    картинки, и без этого сцена в этот момент меняет оттенок;
 3) кадры в начале и в конце, которые на картинку не похожи (ролик начался тёмной сценой и пришёл к картинке через
    секунду), отбрасываются; --skip N — отбросить первые N кадров самому;
 4) у боковых границ области ролик на --edge точек плавно переходит в картинку;
 5) петля: последние --fade кадров наплывом переходят в первые — без этого на стыке рывок. Остальной ролик цел.
    Наплыв в полсекунды (12 кадров) хорош там, где движение быстрое (волны, кроны): двоится недолго. Где ролик течёт
    медленно, а конец на начало не похож (сияние и звёзды льда, облака небесного острова, затихающий оазис), короткий
    наплыв виден как рывок раз в петлю — там --fade 24…30: стык растворяется, стоячее начало ролика уходит в наплыв;
 6) --even — ровный ход: Kling часть роликов отдаёт «через кадр» (поза меняется на каждом втором кадре, между ними
    кадр почти стоит; хозяин игры такое видит сразу: «ты сгенил видос со стоп-кадрами»). Почти стоящий кадр
    заменяется промежуточным — соседние разные кадры сдвигаются навстречу по оптическому потоку (как в
    motion-live.py). Кадр по-прежнему весь из ролика; нужно ли это ролику — видно по самой сборке: без --even она
    пишет, сколько шагов почти стоят.
H.264 High 4.0 без звука, один ключевой кадр (как у motion-live.py). Рядом с выходом — <имя>_check.jpg: картинка |
первый кадр | последний кадр перед наплывом. Нужны numpy, OpenCV, Pillow и ffmpeg."""
import sys, os, subprocess, argparse
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--still', required=True); ap.add_argument('--clip', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--region'); ap.add_argument('--fade', type=int, default=12); ap.add_argument('--skip', type=int, default=-1)
ap.add_argument('--crf', default='26'); ap.add_argument('--edge', type=int, default=16)
ap.add_argument('--noalign', action='store_true'); ap.add_argument('--notone', action='store_true'); ap.add_argument('--even', action='store_true')
# --keep МАСКА.png: где маска белая, во всех кадрах стоит картинка (мягкий край — серым). Для того, что генератор дорисовал
# или увёл не туда: 27.11.2026 у острова Зазеркалья — круги-капли на спокойном озере, у трона — облачная гряда в углу, которую
# он посреди ролика возвращал наплывом. Вклеивается до сжатия — в один проход, без второго пережатия (оно сдвигало цвет и
# «обновляло» неподвижные места на стыке)
ap.add_argument('--keep')
a = ap.parse_args()
name = os.path.splitext(os.path.basename(a.out))[0]

still = np.asarray(Image.open(a.still).convert('RGB')).astype(np.float32)
H, W = still.shape[:2]
x0, y0, x1, y1 = [float(v) for v in a.region.split(',')] if a.region else (0, 0, 1, 1)
rx0, ry0, rx1, ry1 = round(x0 * W), round(y0 * H), round(x1 * W), round(y1 * H)
rw, rh = rx1 - rx0, ry1 - ry0
ref = still[ry0:ry1, rx0:rx1]

cap = cv2.VideoCapture(a.clip)
fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
frames = []
while True:
    ok, f = cap.read()
    if not ok: break
    frames.append(cv2.cvtColor(cv2.resize(f, (rw, rh), interpolation=cv2.INTER_LANCZOS4), cv2.COLOR_BGR2RGB))
n = len(frames)
if n < a.fade * 3: sys.exit('ролик слишком короткий: %d кадров' % n)


def tiny(x): return cv2.resize(x, (96, max(8, round(96 * x.shape[0] / x.shape[1]))), interpolation=cv2.INTER_AREA).astype(np.float32)


# 3) кадры, не похожие на картинку, в начале и в конце
rt = tiny(ref)
sd = np.array([np.abs(tiny(f) - rt).mean() for f in frames])
lim = 2.0 * np.percentile(sd, 10) + 6
first, last = 0, n - 1
if a.skip >= 0: first = a.skip
else:
    while first < n - 1 and sd[first] > lim: first += 1
while last > first and sd[last] > lim: last -= 1
if first or last < n - 1:
    print('%s: на картинку не похожи кадры в начале (%d) и в конце (%d) - отброшены; отличие: первый кадр %.0f, обычный %.0f из 255'
          % (name, first, n - 1 - last, sd[0], np.percentile(sd, 10)))
frames = frames[first:last + 1]; n = len(frames)
if n < a.fade * 3: sys.exit('после отбора осталось %d кадров' % n)


# 6) ровный ход: шаги между кадрами в самой подвижной пятой части кадра; почти стоящий шаг - вдвое меньше соседних
def steps(fr):
    g_ = np.stack([cv2.resize(cv2.cvtColor(f, cv2.COLOR_RGB2GRAY), (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) for f in fr]).astype(np.float32)
    ac = np.abs(g_ - np.median(g_[::3], axis=0)).mean(axis=0)
    mv_ = ac > np.percentile(ac, 80)
    return np.array([float(np.abs(g_[i + 1] - g_[i])[mv_].mean()) for i in range(len(g_) - 1)])


def spread(d): return np.sort(d)[-len(d) // 3:].mean() / max(1e-6, np.sort(d)[:2 * len(d) // 3].mean())


d_ = steps(frames)
held = [i for i in range(len(d_)) if d_[i] < 0.5 * max([d_[j] for j in range(max(0, i - 2), min(len(d_), i + 3)) if j != i] or [0])]
if len(held) > 0.08 * len(d_) and not a.even:
    print('  ролик идёт рывками: %d шагов из %d почти стоят (разброс шага x%.2f) - выровнять: --even' % (len(held), len(d_), spread(d_)))
if a.even and held:
    keys = [0] + [i + 1 for i in range(len(d_)) if i not in set(held)]      # кадры, где поза действительно новая
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    gx, gy = np.meshgrid(np.arange(rw, dtype=np.float32), np.arange(rh, dtype=np.float32))
    gray_ = {k: cv2.cvtColor(frames[k], cv2.COLOR_RGB2GRAY) for k in keys}
    flows = {}

    def mid(p, q, al):
        if (p, q) not in flows: flows[(p, q)] = (dis.calc(gray_[p], gray_[q], None), dis.calc(gray_[q], gray_[p], None))
        fa, fb = flows[(p, q)]
        wa = cv2.remap(frames[p], gx - al * fa[..., 0], gy - al * fa[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        wb = cv2.remap(frames[q], gx - (1 - al) * fb[..., 0], gy - (1 - al) * fb[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        return cv2.addWeighted(wa, 1 - al, wb, al, 0)

    out_ = []
    for t in range(n):
        if t in gray_: out_.append(frames[t]); continue
        p = max(k for k in keys if k < t); nx = [k for k in keys if k > t]
        out_.append(mid(p, nx[0], (t - p) / (nx[0] - p)) if nx else frames[t])
    print('  ровный ход: %d шагов из %d почти стояли - промежуточные кадры построены по движению (разброс шага был x%.2f, стал x%.2f)'
          % (len(held), len(d_), spread(d_), spread(steps(out_))))
    frames = out_; del flows, gray_

med = np.median(np.stack(frames[::max(1, n // 24)]), axis=0).astype(np.float32)

# 1) совмещение с картинкой: одно на весь ролик
M = np.float32([[1, 0, 0], [0, 1, 0]])
if not a.noalign:
    g1 = cv2.cvtColor(med.astype(np.uint8), cv2.COLOR_RGB2GRAY); g2 = cv2.cvtColor(ref.astype(np.uint8), cv2.COLOR_RGB2GRAY)
    orb = cv2.ORB_create(4000)
    k1, d1 = orb.detectAndCompute(g1, None); k2, d2 = orb.detectAndCompute(g2, None)
    if d1 is not None and d2 is not None:
        m = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(d1, d2), key=lambda q: q.distance)[:1500]
        if len(m) >= 40:
            p1 = np.float32([k1[q.queryIdx].pt for q in m]); p2 = np.float32([k2[q.trainIdx].pt for q in m])
            A, inl = cv2.estimateAffinePartial2D(p1, p2, method=cv2.RANSAC, ransacReprojThreshold=2.0)
            if A is not None and inl is not None and inl.sum() >= 30:
                s = float(np.hypot(A[0, 0], A[0, 1]))
                if 0.97 < s < 1.03 and abs(A[0, 2]) < 0.03 * rw and abs(A[1, 2]) < 0.03 * rh:
                    M = A.astype(np.float32)
                    print('  совмещение по %d точкам: масштаб %.4f, сдвиг %.2f %.2f' % (int(inl.sum()), s, A[0, 2], A[1, 2]))
                else: print('  совмещение не принято (масштаб %.3f, сдвиг %.1f %.1f) - ролик стоит как есть' % (s, A[0, 2], A[1, 2]))


def place(f): return cv2.warpAffine(f, M, (rw, rh), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)


# 2) тон: одна подгонка на весь ролик
gain, off = np.ones(3, np.float32), np.zeros(3, np.float32)
if not a.notone:
    mm = cv2.resize(place(med.astype(np.uint8)), (rw // 8, rh // 8), interpolation=cv2.INTER_AREA).reshape(-1, 3)
    rr = cv2.resize(ref, (rw // 8, rh // 8), interpolation=cv2.INTER_AREA).reshape(-1, 3)
    for c in range(3):
        g, o = np.polyfit(mm[:, c], rr[:, c], 1)
        if 0.85 < g < 1.18 and abs(o) < 24: gain[c], off[c] = g, o
    print('  тон подогнан к картинке: ' + ', '.join('x%.3f %+.1f' % (gain[c], off[c]) for c in range(3)))

# 4) переход в картинку у боковых границ области
wx = np.ones(rw, np.float32)
if a.edge > 0:
    ramp = np.linspace(0, 1, a.edge, dtype=np.float32)
    if rx0 > 0: wx[:a.edge] = ramp
    if rx1 < W: wx[-a.edge:] = ramp[::-1]
wx = wx[None, :, None]


keep = None
if a.keep:
    keep = np.asarray(Image.open(a.keep).convert('L').resize((W, H), Image.BILINEAR)).astype(np.float32)[..., None] / 255
    print('  картинка по маске %s: %.0f%% кадра' % (os.path.basename(a.keep), float(keep.mean()) * 100))


def full(f):
    p = np.clip(place(f) * gain + off, 0, 255)
    out = still.copy()
    out[ry0:ry1, rx0:rx1] = p * wx + ref * (1 - wx)
    if keep is not None: out = out * (1 - keep) + still * keep
    return out


# 5) петля: хвост наплывом переходит в начало
F = a.fade
L = n - F
enc = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (W, H),
                        '-r', '%.3f' % fps, '-i', '-', '-c:v', 'libx264', '-preset', 'veryslow', '-refs', '4', '-level', '4.0', '-crf', a.crf,
                        '-x264-params', 'ipratio=1.0:pbratio=1.0:keyint=600:min-keyint=600:scenecut=0:zones=%d,%d,b=2.0' % (max(1, L - 3), L - 1),
                        '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', a.out], stdin=subprocess.PIPE)
head = None
for i in range(L):
    cur = full(frames[i])
    if i < F:
        k = (i + 0.5) / F
        cur = full(frames[L + i]) * (1 - k) + cur * k
    if i == F: head = cur
    enc.stdin.write(np.clip(cur + 0.5, 0, 255).astype(np.uint8).tobytes())
enc.stdin.close(); enc.wait()
chk = np.hstack([still, full(frames[0]), full(frames[L - 1])])
k = 1800 / chk.shape[1]
Image.fromarray(cv2.resize(np.clip(chk, 0, 255).astype(np.uint8), (1800, round(chk.shape[0] * k)), interpolation=cv2.INTER_AREA)).save(
    os.path.join(os.path.dirname(a.out), name + '_check.jpg'), quality=85)
d = float(np.abs(tiny(full(frames[0])) - tiny(full(frames[n - 1]))).mean())
print('  петля %d кадров, %.1f к/с (%.2f с): ролик целиком (%d кадров), стык наплывом %d кадров; первый и последний кадр различаются на %.1f из 255'
      % (L, fps, L / fps, n, F, d))
print('  %s: %dx%d, %d КБ' % (a.out, W, H, os.path.getsize(a.out) // 1024))
