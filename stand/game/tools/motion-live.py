"""Живая картинка из ролика генератора, который держит камеру (Kling 4.0): картинка игры стоит, из ролика берётся всё,
что по-настоящему движется, — вода, кроны, огни, облака, лепестки.

    python tools/motion-live.py --still КАРТИНКА --clip РОЛИК.mp4 --out ВЫХОД.mp4
                               [--region x0,y0,x1,y1] [--zones ФАЙЛ.json --zone ИМЯ] [--size ШxВ]
                               [--t0 3.5 --t1 8] [--grow 5] [--feather 4] [--minarea 120] [--blur 2.2]
                               [--pin 1] [--pinsigma 0] [--k 6 --tau 5 --a0 4 --a1 8] [--htau 22 --hchroma 12] [--hf 9]
                               [--fade 16] [--minloop 0.7] [--plainloop] [--crf 25] [--master ФАЙЛ.mkv [--remaster]]
                               [--keepdup] [--nostab] [--nocolor] [--nohf] [--nofast] [--maskonly]

Чем отличается от motion-loop.py (Seedance Mini, 10.11.2026): там ролик «дышал» целиком, поэтому из него брали только
быстрые частицы и размеченную вручную воду. Kling 4.0 рисунок держит, зато (1) уводит свет и цвет — небо за несколько
секунд меняет оттенок; (2) двигает много настоящего — ветки, ткань, траву; (3) идёт неровно — стоит в начале и в
конце, а то и «через кадр». Здесь:

 0) ход ролика выравнивается (--keepdup — не надо): кадры, которые на картинку не похожи (ролик начался тёмной сценой),
    отбрасываются; стоячие начало и конец отрезаются; почти стоящие кадры посреди ролика заменяются промежуточными по
    оптическому потоку; точные повторы выкидываются, частота кадров снижается во столько же раз;
 1) кадры ролика приводятся к своему месту на картинке (--region — доли картинки, если ролик снят с её части: арена боя
    снимается с середины 9:16, а картинка 2:3), совмещаются с ней, и каждый кадр ставится на место по неподвижному
    рисунку — камера ролика «дышит» до нескольких точек (--nostab — не надо);
 2) цвет прибивается к картинке: общий тон ролика подгоняется по опорному кадру (--nocolor — не надо), потом из каждого
    кадра убирается его крупное размытое отличие от картинки (--pin, ширина размытия --pinsigma, 0 — двенадцатая часть
    кадра). Уходит смена освещения, движение остаётся;
 3) где движется — решает сам ролик: средняя по времени разница размытого (--blur) кадра с медианой ролика, приведённая
    к яркости места. Больше --t1 — кадр идёт как есть, меньше --t0 — стоит картинка; пятна мельче --minarea точек не в
    счёт, пятно расширяется (--grow) и растушёвывается (--feather). Зоны из файла ({"zones": [...], "holes": [...]} в
    долях картинки, формат motion-loop.py): zones — принудительно «движется», holes — принудительно «стоит» (лодка,
    которая в ролике уплывает; каменный пол, по которому генератор пустил круги);
 4) вне пятен остаются быстрые одиночные частицы (лепестки, снег, блики) — кадр минус его медиана за ±--k кадров, порог
    --tau; то, что дрожит на месте постоянно, гасится (--a0..--a1). В «дырах» проходят только цветные пятнышки не
    мельче 5 точек — контрастнее --htau и с отличием цвета больше --hchroma; линии и бесцветные блики — нет
    (--nofast — слоя частиц нет вовсе);
 5) в пятнах мелкий рисунок (тушь, скринтон) возвращается из картинки там, где кадр на неё похож (--hf — насколько
    похож; --nohf — не надо);
 6) петля: из ролика берётся отрезок не короче --minloop его длины, у которого живые места в начале и в конце похожи
    больше всего, и замыкается наплывом --fade кадров (--plainloop — без поиска, ролик целиком). H.264 High 4.0 без
    звука, один ключевой кадр, качество кадров выровнено, хвост сжат не хуже середины (--crf; --master — ещё и копия
    без потерь, --remaster — только пережать её заново, петлю не собирать). У границ области (--region) движение
    сходит на нет.
Рядом с выходом: <имя>_act.jpg (кадр и где он живой) и <имя>_check.jpg (картинка | кадр | разница x4); --maskonly —
только <имя>_mask.jpg (карта движения и пятна), без сборки."""
import sys, os, json, subprocess, argparse
import numpy as np, cv2
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument('--still', required=True); ap.add_argument('--clip', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--region'); ap.add_argument('--zones'); ap.add_argument('--zone'); ap.add_argument('--size')
ap.add_argument('--t0', type=float, default=3.5); ap.add_argument('--t1', type=float, default=8)
ap.add_argument('--grow', type=int, default=5); ap.add_argument('--feather', type=float, default=4)
ap.add_argument('--minarea', type=int, default=120)
ap.add_argument('--pin', type=float, default=1); ap.add_argument('--pinsigma', type=float, default=0)
ap.add_argument('--fade', type=int, default=16); ap.add_argument('--crf', default='25')
ap.add_argument('--k', type=int, default=6); ap.add_argument('--tau', type=float, default=5)
ap.add_argument('--a0', type=float, default=4); ap.add_argument('--a1', type=float, default=8)
ap.add_argument('--keepdup', action='store_true'); ap.add_argument('--nohf', action='store_true'); ap.add_argument('--nofast', action='store_true')
ap.add_argument('--nostab', action='store_true'); ap.add_argument('--nocolor', action='store_true')
ap.add_argument('--blur', type=float, default=2.2); ap.add_argument('--maskonly', action='store_true'); ap.add_argument('--master'); ap.add_argument('--remaster', action='store_true')
ap.add_argument('--hf', type=float, default=9); ap.add_argument('--htau', type=float, default=22); ap.add_argument('--hchroma', type=float, default=12)
ap.add_argument('--minloop', type=float, default=0.7); ap.add_argument('--plainloop', action='store_true')
a = ap.parse_args()
name = os.path.splitext(os.path.basename(a.out))[0]
odir = os.path.dirname(os.path.abspath(a.out))
LUM = np.array([0.299, 0.587, 0.114], dtype=np.float32)

# Сжатие петли. Ключевой кадр в ролике один - первый. По умолчанию x264 делает его заметно чище остальных (ipratio 1.4),
# и на каждом повторе петли живые места «щёлкают» резкостью (замер: разница последнего кадра с первым в живых местах в
# 2-5 раз больше обычной разницы соседних). Поэтому качество кадров выровнено: ipratio = pbratio = 1.
# Вторая причина щелчка - хвост: последние кадры ролика кодек сжимает хуже остальных (на них никто не ссылается, и
# mbtree снимает с них качество: отличие от оригинала в живых местах 7,6 против 5,6 в середине). Трём последним кадрам
# битрейт поднят вдвое (zones) - они выходят как середина; шов против обычного шага x1,85 -> x1,67, вес +2%.
# Пробовал и дописывать кодеку в хвост повтор начала с отрезанием без пересжатия: шов тот же (x1,6), но резать можно
# только без B-кадров, а без них эти ролики на треть тяжелее. Остаток шва - шум сжатия: у последнего кадра и у ключевого
# он разный, убрать это можно только битрейтом (crf 20 против 25: x1,9 вместо x2,4 и вес в 1,7 раза больше).
# Уровень 4.0 и четыре опорных кадра: с настройками veryslow (16 опорных) ролик 1280x720 и тем более 1024x1536 выходит
# уровнем 5.0 - простые телефоны такой аппаратно не декодируют (прежние петли 960x540 были 4.0).
def encode(frames, n, fps, w, h):
    """frames - кадры RGB целиком (w x h), n - сколько их. Пишет a.out и, если просили, мастер без потерь."""
    src = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '%dx%d' % (w, h), '-r', '%.3f' % fps, '-i', '-']
    enc = subprocess.Popen(src + ['-c:v', 'libx264', '-preset', 'veryslow', '-refs', '4', '-level', '4.0', '-crf', a.crf,
                                  '-x264-params', 'ipratio=1.0:pbratio=1.0:keyint=600:min-keyint=600:scenecut=0:zones=%d,%d,b=2.0' % (max(1, n - 3), n - 1),
                                  '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', a.out], stdin=subprocess.PIPE)
    mst = subprocess.Popen(src + ['-c:v', 'ffv1', a.master], stdin=subprocess.PIPE) if a.master and not a.remaster else None
    for f in frames:
        b = f.tobytes(); enc.stdin.write(b)
        if mst: mst.stdin.write(b)
    enc.stdin.close(); enc.wait()
    if mst: mst.stdin.close(); mst.wait()
if a.remaster:   # только пережать готовый мастер без потерь (--master) с другими настройками, не собирая петлю заново
    cap = cv2.VideoCapture(a.master); fps_ = cap.get(cv2.CAP_PROP_FPS) or 24.0; fr_ = []
    while True:
        ok, f = cap.read()
        if not ok: break
        fr_.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB))
    cap.release()
    encode(iter(fr_), len(fr_), fps_, fr_[0].shape[1], fr_[0].shape[0])
    print('%s: пережат из мастера, %d кадров, %d КБ' % (a.out, len(fr_), os.path.getsize(a.out) // 1024))
    sys.exit(0)
def lp(x, s): return cv2.GaussianBlur(x, (0, 0), s)
def lp_big(x, s):
    """Крупное размытие через уменьшение: в 8 раз быстрее, результат тот же на глаз."""
    h, w = x.shape[:2]
    q = cv2.resize(x, (max(8, w // 8), max(8, h // 8)), interpolation=cv2.INTER_AREA)
    return cv2.resize(cv2.GaussianBlur(q, (0, 0), s / 8), (w, h), interpolation=cv2.INTER_LINEAR)

st_im = Image.open(a.still).convert('RGB')
if a.size: W, H = [int(v) for v in a.size.split('x')]
else: W, H = st_im.width + st_im.width % 2, st_im.height + st_im.height % 2
if st_im.size != (W, H): st_im = st_im.resize((W, H), Image.LANCZOS)
still = np.asarray(st_im).copy()
rx0, ry0, rx1, ry1 = 0, 0, W, H
if a.region:
    q = [float(v) for v in a.region.split(',')]
    rx0, ry0, rx1, ry1 = round(q[0] * W), round(q[1] * H), round(q[2] * W), round(q[3] * H)
rw, rh = rx1 - rx0, ry1 - ry0
S8 = still[ry0:ry1, rx0:rx1]
S = S8.astype(np.float32)

# кадры ролика
cap = cv2.VideoCapture(a.clip); src_fps = cap.get(cv2.CAP_PROP_FPS) or 24.0; raw = []
while True:
    ok, f = cap.read()
    if not ok: break
    raw.append(f)
cap.release()
# Опорный кадр - тот, что и есть картинка: по нему совмещение и тон. Обычно это первый кадр. Но ролик «по образцу» может
# начаться не с картинки: ледяная арена оба раза из двух начиналась тёмной сценой и приходила к картинке за секунду
# (второй дубль) или только к концу (первый). Кадры, которые на картинку не похожи, в петлю не идут: остаётся самый
# длинный отрезок похожих подряд; осталось меньше двух секунд - ролик надо переснять.
def _tiny(x): return cv2.resize(x, (96, max(8, round(96 * x.shape[0] / x.shape[1]))), interpolation=cv2.INTER_AREA).astype(np.float32)
_st = _tiny(cv2.cvtColor(S8, cv2.COLOR_RGB2BGR))
sd = np.array([float(np.abs(_tiny(f) - _st).mean()) for f in raw])
alike = sd <= 2.0 * float(np.percentile(sd, 10)) + 6
runs, i_ = [], 0
while i_ < len(raw):
    if alike[i_]:
        j_ = i_
        while j_ + 1 < len(raw) and alike[j_ + 1]: j_ += 1
        runs.append((j_ - i_ + 1, i_, j_)); i_ = j_ + 1
    else: i_ += 1
_, r0, r1 = max(runs)
if r1 - r0 + 1 < len(raw):
    print('%s: ролик похож на картинку только в кадрах %d..%d из %d (отличие от неё: в начале %.0f, в конце %.0f, в этих кадрах %.0f из 255) - остальные отброшены' % (
        name, r0, r1, len(raw), sd[0], sd[-1], float(sd[r0:r1 + 1].mean())))
    if r1 - r0 + 1 < 2 * src_fps: sys.exit('%s: от ролика осталось %d кадров - его надо переснять' % (name, r1 - r0 + 1))
    raw = raw[r0:r1 + 1]; sd = sd[r0:r1 + 1]
ref_i = 0 if sd[0] <= 1.15 * float(sd.min()) + 1 else int(sd.argmin())
first_raw = raw[ref_i]   # стоячее начало ниже может быть отрезано - опорный кадр запоминается здесь
# Ровный ход. Kling 4.0 часть роликов отдаёт «через кадр» или «через два»: поза меняется на каждом втором-третьем кадре,
# а между ними кадр почти стоит (вертикальный ролик арены новичков, снятый по первому кадру, шёл так весь; хозяин игры
# увидел сразу: «ты сгенил видос со стоп-кадрами»). И начало с концом бывают неподвижными на 0,4-0,8 с.
#  - стоячие начало и конец отрезаются;
#  - почти стоящий кадр заменяется промежуточным: соседние разные кадры сдвигаются навстречу по оптическому потоку.
def steps(frames):
    g_ = np.stack([cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA) for f in frames]).astype(np.float32)
    ac = np.abs(g_ - np.median(g_[::3], axis=0)).mean(axis=0)
    mv_ = ac > np.percentile(ac, 80)   # самая подвижная пятая часть кадра
    return np.array([float(np.abs(g_[i + 1] - g_[i])[mv_].mean()) for i in range(len(g_) - 1)])
if not a.keepdup:
    d_ = steps(raw); n0 = len(raw)
    sm_ = np.convolve(d_, np.ones(5) / 5, mode='same')
    # Обычный шаг - по более подвижной половине кадров. Но если по такой мерке от ролика остаётся меньше 55% (остров Олимпа:
    # полторы секунды розы почти стоят, потом двухсекундный порыв ветра, потом снова тихо - остался бы один порыв), мерка
    # берётся по всем кадрам: тихие места такого ролика - не стоп-кадр, а его содержание.
    for usual in (float(np.median(np.sort(d_)[len(d_) // 2:])), float(np.median(d_))):
        live = np.nonzero(sm_ > 0.45 * usual)[0]
        lo_i, hi_i = (int(live[0]), int(live[-1]) + 1) if len(live) else (0, len(d_))
        if hi_i - lo_i >= 0.55 * len(d_): break
    if lo_i > 2 or hi_i < len(d_) - 2:
        raw = raw[lo_i:hi_i + 1]; d_ = d_[lo_i:hi_i]
        print('%s: стоячие начало и конец отрезаны: кадры %d..%d из %d' % (name, lo_i, hi_i, n0))
    held = [i for i in range(len(d_)) if d_[i] < 0.5 * max([d_[j] for j in range(max(0, i - 2), min(len(d_), i + 3)) if j != i] or [0])]
    keys = [0] + [i + 1 for i in range(len(d_)) if i not in set(held)]      # кадры, где поза действительно новая
    if len(held) > 0.08 * len(d_):
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        hh, ww = raw[0].shape[:2]
        gx, gy = np.meshgrid(np.arange(ww, dtype=np.float32), np.arange(hh, dtype=np.float32))
        gray_ = {k: cv2.cvtColor(raw[k], cv2.COLOR_BGR2GRAY) for k in keys}
        flows = {}
        def mid(p, n, al):
            if (p, n) not in flows: flows[(p, n)] = (dis.calc(gray_[p], gray_[n], None), dis.calc(gray_[n], gray_[p], None))
            fa, fb = flows[(p, n)]
            wa = cv2.remap(raw[p], gx - al * fa[..., 0], gy - al * fa[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            wb = cv2.remap(raw[n], gx - (1 - al) * fb[..., 0], gy - (1 - al) * fb[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            return cv2.addWeighted(wa, 1 - al, wb, al, 0)
        out_ = []
        for t in range(len(raw)):
            if t in gray_: out_.append(raw[t]); continue
            p = max(k for k in keys if k < t); nx = [k for k in keys if k > t]
            out_.append(mid(p, nx[0], (t - p) / (nx[0] - p)) if nx else raw[t])
        d2 = steps(out_)
        print('%s: ролик шёл рывками - %d шагов из %d почти стояли; промежуточные кадры построены по движению (разброс шага был x%.2f, стал x%.2f)' % (
            name, len(held), len(d_), np.sort(d_)[-len(d_) // 3:].mean() / max(1e-6, np.sort(d_)[:2 * len(d_) // 3].mean()),
            np.sort(d2)[-len(d2) // 3:].mean() / max(1e-6, np.sort(d2)[:2 * len(d2) // 3].mean())))
        raw = out_; del flows, gray_
gs = [cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (0, 0), fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA).astype(np.float32) for f in raw]
nd = np.array([float(np.abs(gs[i + 1] - gs[i]).mean()) for i in range(len(gs) - 1)])
dup = [i + 1 for i in range(len(nd)) if nd[i] < 0.4 * float(np.median(nd))] if not a.keepdup else []
keep_idx = [i for i in range(len(raw)) if i not in set(dup)]
FPS = src_fps * len(keep_idx) / len(raw)
print('%s: ролик %dx%d, кадров %d, повторов выкинуто %d -> %.1f к/с' % (name, raw[0].shape[1], raw[0].shape[0], len(raw), len(dup), FPS))
raw = [raw[i] for i in keep_idx]; N = len(raw); del gs

# 1) на своё место в картинке
up = rw > raw[0].shape[1]
fr = np.stack([cv2.cvtColor(cv2.resize(f, (rw, rh), interpolation=cv2.INTER_CUBIC if up else cv2.INTER_AREA), cv2.COLOR_BGR2RGB) for f in raw]); del raw
orb = cv2.ORB_create(5000)
ks, ds = orb.detectAndCompute(cv2.cvtColor(S8, cv2.COLOR_RGB2GRAY), None)
first = cv2.cvtColor(cv2.resize(first_raw, (rw, rh), interpolation=cv2.INTER_CUBIC if up else cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
kf, df = orb.detectAndCompute(cv2.cvtColor(first, cv2.COLOR_RGB2GRAY), None)
mt = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(ds, df), key=lambda x: x.distance)[:800]
pa = np.float32([ks[x.queryIdx].pt for x in mt]); pb = np.float32([kf[x.trainIdx].pt for x in mt])
M, inl = cv2.estimateAffine2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=2.0)
off = max(abs(M[0, 0] - 1), abs(M[1, 1] - 1)) * max(rw, rh) + abs(M[0, 2]) + abs(M[1, 2]) + (abs(M[0, 1]) + abs(M[1, 0])) * max(rw, rh)
print('  совмещение по %d точкам: масштаб %.4f %.4f, сдвиг %.2f %.2f -> %s' % (int(inl.sum()), M[0, 0], M[1, 1], M[0, 2], M[1, 2], 'кадры стоят на месте' if off < 0.8 else 'кадры подвинуты'))
if off >= 0.8:
    for i in range(N): fr[i] = cv2.warpAffine(fr[i], M, (rw, rh), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    first = cv2.warpAffine(first, M, (rw, rh), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
# камера ролика может «дышать» посреди клипа (арена новичков: до 2 точек и 0,13% масштаба при неподвижных первом и последнем
# кадре). Каждый кадр ставится на место по неподвижному рисунку: сдвиг, масштаб и поворот относительно картинки, ряд
# сглажен по времени (сама оценка шумит на 0,1-0,2 точки, а камера ходит плавно).
if not a.nostab:
    # опорные точки - только там, где рисунок стоит: по качающейся листве оценка камеры врёт (первая сборка «нашла» уход
    # камеры на 1,9 точки там, где её не было, - и сама добавила дрожь)
    q_ = np.stack([cv2.resize(cv2.cvtColor(f, cv2.COLOR_RGB2GRAY), (rw // 4, rh // 4), interpolation=cv2.INTER_AREA) for f in fr]).astype(np.float32)
    a0_ = lp(np.abs(q_ - np.median(q_[::3], axis=0)).mean(axis=0), 2.0); del q_
    calm = cv2.resize((a0_ < np.percentile(a0_, 60)).astype(np.uint8), (rw, rh), interpolation=cv2.INTER_NEAREST)
    sel = [j for j, kp in enumerate(ks) if calm[min(rh - 1, int(kp.pt[1])), min(rw - 1, int(kp.pt[0]))]]
    ks_s = [ks[j] for j in sel]; ds_s = ds[sel]
    P = np.zeros((N, 4), np.float32)   # tx, ty, масштаб - 1, поворот
    for i in range(N):
        k2, d2 = orb.detectAndCompute(cv2.cvtColor(fr[i], cv2.COLOR_RGB2GRAY), None)
        mm = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(ds_s, d2), key=lambda x: x.distance)[:700]
        A, il = cv2.estimateAffinePartial2D(np.float32([ks_s[x.queryIdx].pt for x in mm]), np.float32([k2[x.trainIdx].pt for x in mm]), method=cv2.RANSAC, ransacReprojThreshold=1.2)
        if A is not None and int(il.sum()) >= 80: P[i] = [A[0, 2], A[1, 2], float(np.hypot(A[0, 0], A[1, 0])) - 1, float(np.arctan2(A[1, 0], A[0, 0]))]
    worst = float(np.abs(P[:, :2]).max() + np.abs(P[:, 2]).max() * max(rw, rh) / 2)
    if worst > 0.3:
        Ps = cv2.GaussianBlur(P.reshape(N, 4, 1), (1, 0), 0, sigmaY=2.0, borderType=cv2.BORDER_REPLICATE).reshape(N, 4)
        for i in range(N):
            tx, ty, sc, ro = Ps[i]; c, s_ = (1 + sc) * np.cos(ro), (1 + sc) * np.sin(ro)
            fr[i] = cv2.warpAffine(fr[i], np.float32([[c, -s_, tx], [s_, c, ty]]), (rw, rh), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        print('  камера ходила до %.2f точки (сдвиг до %.2f, масштаб до %.4f) - кадры поставлены на место' % (worst, float(np.abs(P[:, :2]).max()), 1 + float(np.abs(P[:, 2]).max())))
    else:
        print('  камера стоит (уход не больше %.2f точки)' % worst)

# 2) цвет - к картинке: сначала общий сдвиг тона и контраста ролика (по первому кадру, он и есть картинка), потом в каждом
# кадре убирается его крупное размытое отличие от картинки - так уходит смена освещения по ходу ролика
if not a.nocolor:
    f0 = first.astype(np.float32); ks_ = []
    for c in range(3):
        k_, b0 = np.polyfit(lp(f0[..., c], 4).ravel()[::7], lp(S[..., c], 4).ravel()[::7], 1); ks_.append((float(k_), float(b0)))
    lut = [np.clip(np.arange(256, dtype=np.float32) * k_ + b0 + 0.5, 0, 255).astype(np.uint8) for k_, b0 in ks_]
    for i in range(N):
        for c in range(3): fr[i, ..., c] = lut[c][fr[i, ..., c]]
    print('  тон ролика подогнан к картинке: ' + ', '.join('x%.3f %+.1f' % kb for kb in ks_) + ' · первый кадр против картинки: было %.1f, стало %.1f' % (float(np.abs(f0 - S).mean()), float(np.abs(np.stack([lut[c][first[..., c]] for c in range(3)], axis=2).astype(np.float32) - S).mean())))
sig = a.pinsigma or max(rw, rh) / 12.0
if a.pin > 0:
    Slo = lp_big(S, sig); drift = []
    for i in range(N):
        f = fr[i].astype(np.float32); d = Slo - lp_big(f, sig)
        drift.append(float(np.abs(d).mean()))
        fr[i] = np.clip(f + d * a.pin + 0.5, 0, 255).astype(np.uint8)
    print('  цвет: ролик уходил от картинки в среднем на %.1f (в худшем кадре %.1f) из 255 - прибито' % (float(np.mean(drift)), float(np.max(drift))))

# 3) где движется
# Сравниваются размытые кадры (--blur точек): линия, которая дрожит на долю точки, в размытом кадре почти не меняется, а
# настоящее движение (ветка ушла на несколько точек, вода сменила блик, фонарь мигнул) остаётся.
med = np.median(fr[::2], axis=0).astype(np.float32)
medb = lp(med, a.blur)
act = np.zeros((rh, rw), np.float32)
# И сравнивается не сам кадр, а его медиана с четырьмя соседними по времени: снежинка или лепесток пролетают точку за
# кадр-два и в такую медиану не попадают. Иначе густой снег делает «живым» весь кадр (ледяная арена: 55% области, вместе
# с дворцом и берегами) - а одиночные частицы и так идут отдельным слоем (шаг 4).
for i in range(N):
    idx = [min(max(j, 0), N - 1) for j in range(i - 2, i + 3)]
    act += np.abs(lp(np.median(fr[idx], axis=0).astype(np.float32), a.blur) - medb).max(axis=2)
act = lp(act / N, 2.5)
# В тёмных местах то же движение даёт меньшую разницу в числах (ночная арена сакуры: качаются ветки, а «движения» 1,7 из
# 255 - живого вышло 4% кадра). Разница приводится к яркости места: в тени она весит до 2,2 раза больше.
act = act / np.clip(0.3 + 0.7 * lp(S @ LUM, 25) / 110.0, 0.45, 1.25)
pc = np.percentile(act, [50, 75, 90, 95, 99])
print('  движение по точкам: половина кадра до %.1f, три четверти до %.1f, 90%% до %.1f, 95%% до %.1f, 99%% до %.1f' % tuple(pc))
core = (act > (a.t0 + a.t1) / 2).astype(np.uint8)
n_, lab_, stats_, _ = cv2.connectedComponentsWithStats(core, connectivity=8)
for k_ in range(1, n_):
    if stats_[k_, cv2.CC_STAT_AREA] < a.minarea: core[lab_ == k_] = 0
grown = cv2.dilate(core, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * a.grow + 1, 2 * a.grow + 1))).astype(np.float32)
soft = np.clip((act - a.t0) / (a.t1 - a.t0), 0, 1) * cv2.dilate(core, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (4 * a.grow + 1, 4 * a.grow + 1)))
m = np.maximum(grown, soft)
hole_px = None
if a.zones:
    z = json.load(open(a.zones, encoding='utf-8'))
    if a.zone: z = z.get(a.zone, {})
    full = np.zeros((H, W), np.float32); hole = np.zeros((H, W), np.float32)
    for poly in z.get('zones', []): cv2.fillPoly(full, [np.array([(round(x * W), round(y * H)) for x, y in poly], np.int32)], 1.0)
    for poly in z.get('holes', []): cv2.fillPoly(hole, [np.array([(round(x * W), round(y * H)) for x, y in poly], np.int32)], 1.0)
    m = np.maximum(m, full[ry0:ry1, rx0:rx1]) * (1 - hole[ry0:ry1, rx0:rx1])
    if hole.any(): hole_px = hole[ry0:ry1, rx0:rx1] > 0.5
m = lp(m, a.feather)
# у внутренних границ области движение сходит на нет: за ними стоит картинка
ramp = np.ones((rh, rw), np.float32); R = 28
xs = np.clip(np.arange(rw, dtype=np.float32) / R, 0, 1); ys = np.clip(np.arange(rh, dtype=np.float32) / R, 0, 1)
if rx0 > 0: ramp *= xs[None, :]
if rx1 < W: ramp *= xs[::-1][None, :]
if ry0 > 0: ramp *= ys[:, None]
if ry1 < H: ramp *= ys[::-1][:, None]
m = (m * ramp)[..., None]
print('  живого: %.0f%% области (порог %.1f..%.1f), движение в среднем %.2f из 255' % (100 * float((m > 0.5).mean()), a.t0, a.t1, float(act.mean())))
if a.maskonly:
    mid = still.copy(); mid[ry0:ry1, rx0:rx1] = fr[N // 2]
    mfull = np.zeros((H, W), np.float32); mfull[ry0:ry1, rx0:rx1] = m[..., 0]
    hm = np.zeros((H, W), np.float32); hm[ry0:ry1, rx0:rx1] = act
    heat = cv2.cvtColor(cv2.applyColorMap(np.clip(hm * 14, 0, 255).astype(np.uint8), cv2.COLORMAP_INFERNO), cv2.COLOR_BGR2RGB)
    s2 = lambda x: cv2.resize(x, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    Image.fromarray(np.hstack([s2(heat), s2((mid.astype(np.float32) * (0.3 + 0.7 * mfull[..., None])).astype(np.uint8))])).save(os.path.join(odir, name + '_mask.jpg'), quality=86)
    sys.exit(0)

# 4) быстрые одиночные частицы вне пятен
fast = None
keep = np.ones((rh, rw, 1), np.float32)
if not a.nofast:
    fast = np.zeros((N, rh, rw, 3), np.int16); af = np.zeros((rh, rw), np.float32)
    K5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    for i in range(N):
        idx = [min(max(j, 0), N - 1) for j in range(i - a.k, i + a.k + 1)]
        d_ = fr[i].astype(np.float32) - np.median(fr[idx], axis=0).astype(np.float32)
        mag = np.abs(d_).max(axis=2)
        w_ = np.clip((mag - a.tau) / a.tau, 0, 1)
        if hole_px is not None:
            # в «дырах» (holes) стоит картинка, а из частиц проходят только цветные пятнышки - лепестки, огни. Два
            # условия сразу. Цвет: на арене сакуры Kling пустил по каменному полу круги, как по воде, - белые кольца
            # толщиной до 6 точек; по форме от лепестка их не отделить («раскрытие» пятном 5-7 точек оставляет обрывки
            # колец), зато они бесцветные: у колец цвет отличается от пола на 1-4 из 255, у лепестков - на 35-50.
            # Форма: на неоновой арене камера ролика отъезжает, и швы бирюзовой плитки ползут - обрывки швов цветные,
            # но тонкие (2-3 точки); «раскрытие» пятном 5 точек их стирает, лепестки (от 6 точек) остаются.
            ch_ = d_.max(axis=2) - d_.min(axis=2)
            b_ = cv2.dilate(cv2.morphologyEx(((mag > a.htau) & (ch_ > a.hchroma)).astype(np.uint8), cv2.MORPH_OPEN, K5), K5)
            w_ = np.where(hole_px, lp(b_.astype(np.float32), 1.0) * w_, w_)
        d_ = d_ * w_[..., None]
        fast[i] = np.round(d_).astype(np.int16); af += np.abs(d_).max(axis=2)
    keep = (1 - np.clip((lp(af / N, 3) - a.a0) / (a.a1 - a.a0), 0, 1))[..., None]

# 5) сборка
# Мелкий рисунок картинки возвращается только туда, где кадр совпал с ней почти точно (сравнение на 1,5 точки, по худшему
# из трёх цветов): неподвижный камень посреди бегущей воды остаётся резким, как на картинке. Если сравнивать грубее
# (как в motion-loop.py - 3 точки по яркости), у ветки, ушедшей на пару точек, остаётся призрак прежнего контура.
st_hi = S - lp(S, 1.6); st_l = lp(S, 1.5)
comp = np.empty((N, rh, rw, 3), np.uint8)
for i in range(N):
    f = fr[i].astype(np.float32)
    if a.nohf: zone = f
    else:
        lo_ = lp(f, 1.6)
        g = np.exp(-(lp(np.abs(lp(f, 1.5) - st_l).max(axis=2), 1.2) / a.hf) ** 2)[..., None]
        zone = lo_ + g * st_hi + (1 - g) * (f - lo_)
    base = S if fast is None else S + fast[i].astype(np.float32) * keep
    comp[i] = np.clip(base * (1 - m) + zone * m + 0.5, 0, 255).astype(np.uint8)
del fast, fr

# 6) петля и запись. Ролик «по образцу» сам не сходится: конец не похож на начало. Петля режется там, где живые места в
# двух моментах похожи больше всего (кроны и цветы качаются туда-сюда - похожая поза находится), и замыкается наплывом:
# X кадров после конца петли вплывают в её первые X кадров. Длина петли - не меньше --minloop от ролика.
X = min(a.fade, N // 4)
s0, e0 = 0, N - X
if not a.plainloop:
    mm_ = cv2.resize(m[..., 0], (rw // 4, rh // 4), interpolation=cv2.INTER_AREA) > 0.3
    if mm_.sum() > 50:
        sm = np.stack([cv2.resize(c, (rw // 4, rh // 4), interpolation=cv2.INTER_AREA)[mm_] for c in comp]).astype(np.float32).reshape(N, -1)
        D = np.empty((N, N), np.float32)
        for i in range(N): D[i] = np.abs(sm - sm[i]).mean(axis=1)
        cand = []; minlen = int(round(a.minloop * N))
        for s_ in range(0, N - X - minlen + 1):
            for e_ in range(s_ + minlen, N - X + 1):
                cand.append((float(np.mean([D[s_ + j, e_ + j] for j in range(X)])), s_, e_))
        plain = float(np.mean([D[j, N - X + j] for j in range(X)]))
        if cand:
            lowest = min(c[0] for c in cand)
            # из стыков, которые хуже лучшего не больше чем на 12%, берётся самая длинная петля: короткая заметно повторяется
            best = max((c for c in cand if c[0] <= lowest * 1.12), key=lambda c: (c[2] - c[1], -c[0]))
            s0, e0 = best[1], best[2]
            print('  петля: кадры %d..%d из %d (несходство стыка %.2f, лучшее возможное %.2f; без поиска было бы %.2f)' % (s0, e0, N, best[0], lowest, plain))
L = e0 - s0
res = []
for i in range(L):
    if i < X:
        t = (i + 1) / (X + 1); t = t * t * (3 - 2 * t)
        res.append(np.clip(comp[e0 + i].astype(np.float32) * (1 - t) + comp[s0 + i].astype(np.float32) * t + 0.5, 0, 255).astype(np.uint8))
    else: res.append(comp[s0 + i])
dd = lambda p, q: float(np.abs(p.astype(np.float32) - q.astype(np.float32)).mean())
print('  петля %d кадров, %.1f к/с (%.2f с) · шов %.2f при обычной разнице соседних %.2f' % (len(res), FPS, len(res) / FPS, dd(res[-1], res[0]), float(np.mean([dd(res[i], res[i + 1]) for i in range(len(res) // 4, len(res) // 2)]))))
def full():
    frame = still.copy()
    for r in res:
        frame[ry0:ry1, rx0:rx1] = r
        yield frame
encode(full(), len(res), FPS, W, H)
print('  %s: %dx%d, %d КБ' % (a.out, W, H, os.path.getsize(a.out) // 1024))

mid = still.copy(); mid[ry0:ry1, rx0:rx1] = res[len(res) // 2]
mfull = np.zeros((H, W), np.float32); mfull[ry0:ry1, rx0:rx1] = m[..., 0]
tint = (mid.astype(np.float32) * (0.35 + 0.65 * mfull[..., None]) + np.array([255, 40, 160], np.float32) * 0.0).astype(np.uint8)
s2 = lambda x: cv2.resize(x, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
Image.fromarray(np.hstack([s2(mid), s2(tint)])).save(os.path.join(odir, name + '_act.jpg'), quality=86)
chk = np.hstack([s2(still), s2(mid), s2(np.clip(np.abs(mid.astype(np.float32) - still.astype(np.float32)) * 4, 0, 255).astype(np.uint8))])
Image.fromarray(chk).save(os.path.join(odir, name + '_check.jpg'), quality=86)
