"""Картинка острова или арены из исходника генератора (обычно 2K) — в размер игры.

    python tools/island-art.py island <id> <исходник>   -> public/islands/<id>.webp  (1280x720, WebP q82)
    python tools/island-art.py stage <id> <исходник>    -> public/battle/<id>.webp   (1024x1536, WebP q80)
    python tools/island-art.py all <папка>              — всё, что лежит в папке: island-<id>.png и stage-<id>.png

Исходник обрезается по центру до 16:9 (остров) или 2:3 (арена) и уменьшается. Арена лежит в бою под затемнением,
поэтому сжата чуть сильнее. id — rookie, beach, sakura, neon, oasis, ice, sky, olympus, inferno, atlantis, dragon, mirror, throne; у арен ещё boss-<id босса>.

После замены острова: копии islands/sm (python tools/thumbs.py) и новый номер в ISLAND_V (fx.js, islandV). После замены
арены или подиума (подиум — tools/stage-base.py) — запись в STAGE_V (app.js, рядом со stageLoad) и правило с теми же
номерами в конце battle.css, как блок ARENA27 (сверяет test/arenas-9-13.test.js). Номера только растут: с ?v= картинка
кэшируется у игроков навсегда.
Ролик-петлю острова (islands/<id>.mp4) после замены картинки нужно пересобрать (tools/prompts/motion.md) или убрать
остров из LOOP_ISLANDS в fx.js: в ролике стоит прежняя картинка.
Как нарисованы картинки 14.11.2026 — tools/prompts/islands-2026-11-14.md. Нужен Pillow (pip install pillow)."""
import glob, os, sys
from PIL import Image

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
IDS = ['rookie', 'beach', 'sakura', 'neon', 'oasis', 'ice', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne']
# арены боссов в Испытаниях (15.11.2026) — только stage: public/battle/boss-<id>.webp (tools/prompts/boss-arenas.md)
IDS += ['boss-' + b for b in ('doflamingo', 'itachi', 'aizen', 'sukuna', 'muzan', 'eren', 'aki', 'garou', 'zeref', 'tartaglia')]
# арены Бездны (04.12.2026) — только stage: залы отрядов этажей I–II и III–IV (tools/prompts/abyss-art.md)
IDS += ['abyss-isle', 'abyss-pit']
KINDS = {  # вид: (папка, размер, качество)
    'island': ('islands', (1280, 720), 82),
    'stage': ('battle', (1024, 1536), 80),
}


def fit(im, size):
    """Обрезка по центру до нужных пропорций и уменьшение."""
    w, h = im.size
    want = size[0] / size[1]
    if w / h > want:
        nw = round(h * want)
        x = (w - nw) // 2
        im = im.crop((x, 0, x + nw, h))
    else:
        nh = round(w / want)
        y = (h - nh) // 2
        im = im.crop((0, y, w, y + nh))
    return im.resize(size, Image.LANCZOS)


def make(kind, iid, src):
    if kind not in KINDS or iid not in IDS:
        sys.exit(f'не знаю «{kind} {iid}»: вид — island или stage, остров — {", ".join(IDS)}')
    folder, size, q = KINDS[kind]
    im = Image.open(src).convert('RGB')
    if im.width < size[0] or im.height < size[1]:
        print(f'  внимание: исходник {im.width}x{im.height} меньше нужного {size[0]}x{size[1]} — будет растянут')
    dst = os.path.join(PUB, folder, iid + '.webp')
    fit(im, size).save(dst, 'WEBP', quality=q, method=6)
    print(f'{folder}/{iid}.webp {size[0]}x{size[1]} {os.path.getsize(dst) // 1024} KB  <- {os.path.basename(src)} {im.width}x{im.height}')


if __name__ == '__main__':
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == 'all':
        found = 0
        for kind in KINDS:
            for iid in IDS:
                for src in glob.glob(os.path.join(a[1], f'{kind}-{iid}.*')):
                    make(kind, iid, src)
                    found += 1
                    break
        print('готово:', found, 'картинок. Дальше: python tools/thumbs.py и поднять ?v=')
    elif len(a) == 3:
        make(*a)
    else:
        sys.exit(__doc__)
