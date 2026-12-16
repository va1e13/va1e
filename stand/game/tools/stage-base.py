"""Подиум под карту на арене боя — из картинки генератора на зелёном фоне.

    python tools/stage-base.py <id арены> <исходник> [--sheet=лист.jpg] [--wide=3.4] [--full] [--out=файл.webp]
                                                                                    -> public/battle/<id>-base.webp

--wide — подиум уже этой доли (ширина к высоте) растягивается в ширину, но не больше чем в 1,6 раза: Nano Banana рисует
подиумы боссов в 2–2,4 раза шире высоты, хотя в заявке «в четыре раза», и вписанные по высоте они выходили вдвое уже
подиумов островов (480 точек). В бою подиум около 110×27 точек — растяжку там не видно.

--full — после этого растянуть подиум на всю ширину 480, как у подиумов островов 1–8: соседние подиумы сливаются в гряду
под рядом карт (так сделаны подиумы островов 9–13 26.11.2026 — tools/prompts/islands-2026-11-26.md; генератор рисовал их
вдвое шире высоты, и --wide с его пределом 1,6 до всей ширины не доставал). --out — записать в этот файл, а не в public.

Исходник с прозрачностью (PNG с альфой — Nano Banana 3, Background: Transparent) берётся как есть. Иначе исходник — Nano Banana Pro на сайте Higgsfield: один подиум на ровном зелёном #00FF00, 3:2 (заявки — tools/prompts/boss-arenas.md;
прежние подиумы островов сделаны иначе, tools/prompts/battle-stages.json). Зелёный -> прозрачность (ключ по «зелёности» точки,
как у живых стикеров, tools/emote-anim.py), подиум обрезается по краю и вписывается в 480x117 по нижнему краю: в бою он
рисуется во всю ширину блока 4:1 (battle.css, .unit .pod), и всё, что выше 1/4 ширины, срезалось бы — поэтому высокий
подиум уменьшается по высоте, а не обрезается. WebP с прозрачностью, q90. Нужны numpy и Pillow."""
import sys, os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
a = [x for x in sys.argv[1:] if not x.startswith('--')]
sheet = next((x.split('=', 1)[1] for x in sys.argv[1:] if x.startswith('--sheet=')), '')
wide = float(next((x.split('=', 1)[1] for x in sys.argv[1:] if x.startswith('--wide=')), '0'))
full = '--full' in sys.argv[1:]
out_file = next((x.split('=', 1)[1] for x in sys.argv[1:] if x.startswith('--out=')), '')
if len(a) != 2: sys.exit(__doc__)
sid, src = a
W, H = 480, 117

src_im = Image.open(src)
rgba = np.asarray(src_im.convert('RGBA')).astype(np.float32) / 255
if src_im.mode in ('RGBA', 'LA') and rgba[..., 3].min() < 0.5:
    # исходник уже с прозрачностью (Nano Banana 3 на сайте Higgsfield, Background: Transparent — 15.12.2026, подставка
    # арены рейда): прозрачность — его, ключ по зелёному не нужен (он съел бы зелёное в самом подиуме)
    out, alpha = rgba[..., :3].copy(), rgba[..., 3].copy()
else:
    rgb = rgba[..., :3]
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.maximum(r, b)
    alpha = 1.0 - np.clip((g - mx - 24 / 255) / (150 / 255), 0, 1)
    dark = (g > mx * 1.6 + 12 / 255) & (g > 60 / 255)
    alpha = np.where(dark, np.minimum(alpha, np.clip(1 - (g - mx) / np.maximum(g, 1e-3), 0, 1)), alpha)
    out = rgb.copy()
    out[..., 1] = np.minimum(g, mx)  # зелёный подмес у края — прижать к большему из R и B
    out[..., 1] = np.where(alpha > 0.999, np.minimum(g, mx + 40 / 255), out[..., 1])
alpha[alpha < 0.04] = 0
ys, xs = np.where(alpha > 0.1)
if not len(xs): sys.exit('на картинке нет подиума: всё зелёное')
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
im = Image.fromarray(np.dstack([np.clip(out * 255 + .5, 0, 255), np.clip(alpha * 255 + .5, 0, 255)]).astype(np.uint8), 'RGBA').crop((x0, y0, x1, y1))
# уменьшение с премультипликацией — без зелёной/тёмной каймы
pm = np.asarray(im).astype(np.float32) / 255
pm[..., :3] *= pm[..., 3:]
s = min(1.6, wide * im.height / im.width) if wide and im.width < wide * im.height else 1.0  # растяжка в ширину
k = min(W / (im.width * s), H / im.height)
nw, nh = max(1, round(im.width * s * k)), max(1, round(im.height * k))
if full: nw = W  # на всю ширину — одно уменьшение-растяжка из исходника, без второго пересчёта
small = np.dstack([np.asarray(Image.fromarray((pm[..., c] * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)).astype(np.float32) / 255 for c in range(4)])
small[..., :3] = np.where(small[..., 3:] > 1e-3, small[..., :3] / np.maximum(small[..., 3:], 1e-3), 0)
tile = Image.fromarray(np.clip(small * 255 + .5, 0, 255).astype(np.uint8), 'RGBA')
canvas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
canvas.alpha_composite(tile, ((W - nw) // 2, H - nh))
dst = out_file or os.path.join(ROOT, 'public', 'battle', sid + '-base.webp')
canvas.save(dst, 'WEBP', quality=90, method=6)
print('%s: %dx%d, подиум %dx%d (%.1f:1 в исходнике %dx%d), %d КБ' % (dst.replace('\\', '/').split('public/')[-1], W, H, nw, nh,
      (x1 - x0) / (y1 - y0), x1 - x0, y1 - y0, os.path.getsize(dst) // 1024))
if sheet:
    S = Image.new('RGB', (W + 20, 2 * H + 30), (30, 20, 50))
    for row, bg in enumerate([(70, 52, 96), (226, 214, 238)]):
        t = Image.new('RGBA', (W, H), bg + (255,)); t.alpha_composite(canvas); S.paste(t.convert('RGB'), (10, 10 + row * (H + 10)))
    S.save(sheet, quality=90)
