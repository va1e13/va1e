"""Лист кадров покадрового эффекта боя (public/visuals/burst-*.webp) из ролика на зелёном фоне. См. tools/prompts/motion.md.

    python tools/fx-sheet.py <ролик.mp4> <выход.webp> <номера кадров через запятую | list> [F=256] [качество=45] [прозрачность=60]

Кадры ролика вырезаются с зелёного фона (цвет фона меряется по углам, примесь фона вычитается, слабое свечение
и лучи по фону отбрасываются) и кладутся сеткой 4 в ряд по F точек. `list` вместо номеров — напечатать долю эффекта
по кадрам и положить рядом лист-превью <ролик>_keyed.jpg: по нему видно, с какого кадра начинается разлёт.
В игре лист показывает battle-fx.js (sheetBurst): 12 кадров, сетка 4x3."""
import sys, os, subprocess, tempfile, shutil
import numpy as np
from PIL import Image

video, out, pick = sys.argv[1], sys.argv[2], sys.argv[3]
F = int(sys.argv[4]) if len(sys.argv) > 4 else 256
q = int(sys.argv[5]) if len(sys.argv) > 5 else 45
aq = int(sys.argv[6]) if len(sys.argv) > 6 else 60


def key(im):
    a = np.asarray(im.convert('RGB'), dtype=np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    # цвет фона - по углам кадра (ролик рисует зелёный не совсем чистым)
    c = np.concatenate([a[:24, :24].reshape(-1, 3), a[:24, -24:].reshape(-1, 3), a[-24:, :24].reshape(-1, 3), a[-24:, -24:].reshape(-1, 3)])
    bg = np.median(c, axis=0)
    if bg[1] - max(bg[0], bg[2]) < 120: bg = np.array([0, 255, 0], dtype=np.float32)   # в углах уже частицы эффекта
    dom = bg[1] - max(bg[0], bg[2])
    true = np.clip(1 - (g - np.maximum(r, b)) / dom, 0, 1)        # доля эффекта в точке (у него зелёный не сильнее остальных)
    al = np.maximum(true, 0.2)
    rgb = np.clip((a - (1 - true[..., None]) * bg) / al[..., None], 0, 255)   # цвет эффекта без примеси фона
    rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]) + 4)
    alpha = np.clip((true - 0.4) / 0.5, 0, 1)                      # слабое свечение и лучи по фону не берём
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA'), float((alpha > 0.5).mean())


tmp = tempfile.mkdtemp(prefix='fxsheet-')
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', video, os.path.join(tmp, '%04d.png')], check=True)
files = sorted(os.listdir(tmp))
frames = [key(Image.open(os.path.join(tmp, f))) for f in files]
shutil.rmtree(tmp)
INK = (22, 11, 42)
if pick == 'list':
    print('кадров', len(frames), '· доля эффекта по кадрам, %:', ' '.join('%.0f' % (c * 100) for _, c in frames))
    n = 16
    idx = [round(i * (len(frames) - 1) / (n - 1)) for i in range(n)]
    W, H = frames[0][0].size
    tw = 240; th = round(H * tw / W)
    sheet = Image.new('RGB', (8 * tw, 2 * th), INK)
    for i, j in enumerate(idx):
        fr = frames[j][0].resize((tw, th), Image.LANCZOS)
        sheet.paste(fr, ((i % 8) * tw, (i // 8) * th), fr)
    sheet.save(os.path.splitext(video)[0] + '_keyed.jpg', quality=90)
    print('на листе кадры:', idx)
    sys.exit()
idx = [int(v) for v in pick.split(',')]
cols = 4
rows = (len(idx) + cols - 1) // cols
sheet = Image.new('RGBA', (cols * F, rows * F), (0, 0, 0, 0))
for i, j in enumerate(idx):
    fr = frames[j][0].convert('RGBa').resize((F, F), Image.LANCZOS).convert('RGBA')
    sheet.paste(fr, ((i % cols) * F, (i // cols) * F))
sheet.save(out, 'WEBP', quality=q, alpha_quality=aq, method=6)
print(out, sheet.size, os.path.getsize(out) // 1024, 'КБ')
