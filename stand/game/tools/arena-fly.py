"""Перелёт между аренами: ролик генератора — в файл игры.

    python tools/arena-fly.py --clip РОЛИК.mov --out public/battle/fly/<id нового острова>.mp4 [--crf 20] [--width 720] [--fps 60]

Ролик (Kling 4.0, image-to-video: первый кадр — арена прежнего острова, последний — нового, 9:16, 5 с;
tools/prompts/arena-fly.md) идёт в сцене нового острова один раз и остаётся на последнем кадре (fx.js: islandArrive).
Тем же скриптом пережимаются заставки боссов (visuals/bosses/intro/<id>.mp4).
Здесь он только пережимается: H.264 High 4.0 без звука, ключевой кадр раз в секунду (нажатие перематывает полёт),
faststart. Кадры не трогаются: ролик не петля, совмещать его с картинкой не нужно.
С 15.11.2026 (хозяин игры: «фон у боссов в плохом качестве и не плавный, не сжимай так сильно и прогони через свфи»,
«и перелёты между аренами тоже очень сильно сжаты»; было CRF 28–29, перелёты ещё и 576 px): на входе — ролик после SVFI
(повторы кадров убраны, движение дорисовано x8 до 192 к/с), --fps 60 берёт из него 60 кадров в секунду (ровно на
экранах 60 и 120 Гц), CRF 20, ширина как у исходника — 720.
Печатает, с какой секунды в кадре уже новая арена — это число идёт в FLY_AT (fx.js): с него выходят подписи сцены.
Считается так: кадр «уже новая арена», если он отличается от последнего кадра меньше чем на треть самого большого
отличия за ролик. Нужны OpenCV, numpy и ffmpeg."""
import sys, os, subprocess, argparse
import numpy as np, cv2

ap = argparse.ArgumentParser()
ap.add_argument('--clip', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--crf', default='20'); ap.add_argument('--width', type=int, default=720)
ap.add_argument('--fps', type=float, default=0)  # 0 — как у ролика
a = ap.parse_args()

cap = cv2.VideoCapture(a.clip)
fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
small = []
while True:
    ok, f = cap.read()
    if not ok: break
    small.append(cv2.resize(f, (90, 160), interpolation=cv2.INTER_AREA).astype(np.float32))
n = len(small)
if n < 48: sys.exit('ролик слишком короткий: %d кадров' % n)
d = np.array([float(np.abs(f - small[-1]).mean()) for f in small])
lim = d.max() / 3
at = n - 1
while at > 0 and d[at - 1] < lim: at -= 1
os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
ofps = a.fps or fps
vf = ('fps=%g,' % a.fps if a.fps else '') + 'scale=%d:-2:flags=lanczos' % a.width
r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', a.clip, '-vf', vf, '-c:v', 'libx264',
                    '-preset', 'veryslow', '-crf', a.crf, '-profile:v', 'high', '-level', '4.0', '-pix_fmt', 'yuv420p', '-g', str(round(ofps)),
                    '-an', '-movflags', '+faststart', a.out])
if r.returncode: sys.exit('ffmpeg не справился')
print('%s: %d кадров по %g к/с (%.2f с) -> %g к/с, %d КБ · новая арена в кадре с %.2f с (кадр %d)' % (
    os.path.basename(a.out), n, fps, n / fps, ofps, os.path.getsize(a.out) // 1024, at / fps, at))
