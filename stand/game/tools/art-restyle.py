"""Перерисовка картинок интерфейса в стиле «манга» через Codex (см. tools/prompts/manga-style.md).

    python tools/art-restyle.py jobs.json [--only=часть_пути,...] [--par=6] [--install]

jobs.json — список заданий:
  {"src": "visuals/rewards/iskry.webp",      путь внутри public/ — размер и формат результата берутся отсюда
   "what": "three gold sparkle crystals",     что нарисовано, простыми словами
   "fresh": true,                             нарисовать заново (иконки, предметы); иначе — по старой картинке, та же композиция
   "kind": "auto|alpha|opaque",               прозрачный фон или нет (auto — как у старой картинки)
   "style_ref": "visuals/rewards/medal-1.webp",  образец рисовки вторым изображением (путь в public/ или в рабочей папке)
   "style_note": "...",                       своё пояснение ко второму изображению (пары «закрыто/открыто»)
   "palette": "source",                       оставить гамму источника (пакеты, баннеры, версы)
   "recolor": "turquoise sea, beige sand, ...",  только перекрасить: рисунок, композиция и скринтон те же, цвета — эти
                                              (острова 09.11.2026: сиреневая палитра стиля сделала их все фиолетовыми)
   "character": true,                         это проводница: держать её образ
   "extra": "...", "margin": 0.04, "ratio": [1, 1], "noun": "game icon"}

Результат — в рабочей папке (ART_WORK или %TEMP%/uwu-art): out/<src>; --install копирует в public/.
Codex берётся из переменной CODEX или ищется сам. Картинки Codex кладёт в ~/.codex/generated_images/<сессия>/."""
import glob, json, os, re, shutil, subprocess, sys, tempfile, time, io
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
sys.stdout.reconfigure(encoding='utf-8')

PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
WORK = os.environ.get('ART_WORK') or os.path.join(tempfile.gettempdir(), 'uwu-art')
GEN = os.path.expanduser('~/.codex/generated_images')
for d in ('out', 'raw', 'ref', 'log'): os.makedirs(os.path.join(WORK, d), exist_ok=True)

def find_codex():
    if os.environ.get('CODEX'): return os.environ['CODEX']
    found = sorted(glob.glob(os.path.expanduser('~/AppData/Local/OpenAI/Codex/bin/*/codex.exe')), key=os.path.getmtime)
    return found[-1] if found else 'codex'
CODEX = find_codex()

STYLE = ("STYLE — colour shoujo manga illustration: confident hand-inked linework in near-black indigo #160b2a with natural line-weight variation (bold outer contours, fine inner lines); "
         "shading drawn with manga screentone dots and fine hatching, never airbrushed; flat colours only from this palette: deep indigo #160b2a and #240c54, violet #6c3c9c, lilac #b46ce4, "
         "pale lilac #fce4fc, one hot pink accent #ff5fa8, warm gold #ffd27a for gold and metal, paper-white highlights. It must look hand-drawn by a professional manga artist and printed in colour, clean and readable.\n"
         "AVOID (these make it look AI-generated): airbrush gradients, glow blobs, bloom, lens flares, glossy plastic shine, 3D-render look, bevels, sparkle and particle spam, sakura blossoms stuck on everything, "
         "bows, extra hearts and gems that are not part of the object, symmetrical filigree, over-detailed noise. No text, no letters, no numbers, no logos, no watermark.")
RECOLOR = ("COLOURS - the source is tinted violet and lilac all over; repaint it in natural, believable colours: {palette}. "
           "Keep it a colour manga illustration: flat colours with the same screentone shading, near-black indigo ink lines #160b2a, paper-white highlights. "
           "No violet or lilac cast over the picture - violet only where something really is violet.\n" + STYLE[STYLE.index('AVOID'):])
SOURCE_PALETTE = ("flat colours taken from the source image's own colour scheme - keep its main hues, accent colour and mood exactly, do not turn it purple - "
                  "with near-black ink lines and paper-white highlights.")
CHARACTER = ("Skin: warm light skin tone #fde3d8 with pink blush #ffb3c7 and violet-tinted screentone shadows - never paper-white or grey. "
             "The girl is the game's guide and must keep exactly the same character design as in the source: a clearly adult woman in her mid-twenties with long wavy lilac hair, "
             "a violet flower ornament in her hair, a dark purple kimono with a gold flower pattern and a gold obi, the same deep neckline as in the source (tasteful and adult, not explicit), "
             "the same pose, gesture, expression and props.")
TRANSPARENT = "The background must be FULLY TRANSPARENT (PNG with alpha): only the object itself, no backdrop, no floor, no shadow plate, no frame around it."
RATIOS = {(1, 1): 'square 1024x1024', (3, 2): 'landscape 1536x1024', (2, 3): 'portrait 1024x1536'}

def has_alpha(im):
    if im.mode not in ('RGBA', 'LA', 'P'): return False
    return sum(im.convert('RGBA').getchannel('A').histogram()[:250]) > 0.05 * im.width * im.height

def pad_to_codex(im, alpha):
    """Дополнить полями до формата Codex (1:1, 3:2, 2:3); вернуть холст и где в нём исходная картинка (в долях)."""
    w, h = im.size
    best = min(RATIOS, key=lambda r: abs(r[0] / r[1] - w / h))
    tw, th = (w, round(w * best[1] / best[0])) if w / h > best[0] / best[1] else (round(h * best[0] / best[1]), h)
    tw, th = max(tw, w), max(th, h)
    canvas = Image.new('RGBA', (tw, th), (0, 0, 0, 0) if alpha else (22, 11, 42, 255))
    ox, oy = (tw - w) // 2, (th - h) // 2
    canvas.paste(im.convert('RGBA'), (ox, oy))
    return canvas, (ox / tw, oy / th, (ox + w) / tw, (oy + h) / th), best

def resolve(p):
    for base in (PUB, os.path.join(WORK, 'out'), WORK):
        if os.path.exists(os.path.join(base, p)): return os.path.join(base, p)
    return p

def run(job, idx):
    src = job['src']
    path = os.path.join(PUB, src)
    if not os.path.exists(path): print(f'[{idx}] {src}: нет такого файла в public/'); return None
    name = re.sub(r'[^\w.-]', '_', src)
    im = Image.open(path)
    kind = job.get('kind', 'auto')
    alpha = kind == 'alpha' or (kind == 'auto' and has_alpha(im))
    fresh = job.get('fresh')
    padded, box, ratio = pad_to_codex(im, alpha)
    if fresh: box, ratio = (0, 0, 1, 1), tuple(job.get('ratio', (1, 1)))
    ref = os.path.join(WORK, 'ref', name + '.png'); padded.save(ref)
    style = STYLE
    if job.get('palette'):
        # 'source' — гамма источника; любая другая строка — свои цвета (красный и золотой удары в бою)
        a = style.index('flat colours only from this palette'); b = style.index('paper-white highlights.') + len('paper-white highlights.')
        own = f"flat colours only: {job['palette']}, with near-black indigo ink lines #160b2a and paper-white highlights."
        style = style[:a] + (SOURCE_PALETTE if job['palette'] == 'source' else own) + style[b:]
    extra = (job.get('extra', '') + '\n') if job.get('extra') else ''
    sref = ['--image', resolve(job['style_ref'])] if job.get('style_ref') else []
    head = "Generate ONE image with your image generation tool. Do nothing else: no files, no code, no shell commands.\n\n"
    if fresh:
        note = (job.get('style_note') or "The attached image is ONLY a drawing-style reference: copy its line art, screentone shading and flat colours exactly, but draw a new subject.") + '\n\n' if sref else ''
        prompt = (head + note + f"Draw ONE {job.get('noun', 'game icon')}, centred, filling about 80% of the canvas: {job['what']}. Output: {RATIOS[ratio]}.\n\n"
                  + style + '\n' + extra + '\n' + TRANSPARENT)
        imgs = sref
    elif job.get('recolor'):
        prompt = (head.replace('Do nothing', 'Use the attached image as the source to recolour. Do nothing')
                  + f"Recolour this game illustration ({job['what']}). Keep the drawing exactly as it is: the same composition, objects and figures in the same places and sizes, "
                  "the same camera angle, the same ink line art, screentone shading and amount of detail - change ONLY the colours. "
                  f"The padded empty margins around the original picture should simply be continued naturally. Output: {RATIOS[ratio]}.\n\n"
                  + RECOLOR.format(palette=job['recolor']) + '\n' + extra + ('\n' + TRANSPARENT if alpha else ''))
        imgs = ['--image', ref]
    else:
        note = (job.get('style_note') or "You get TWO images. Image 1 is the source: keep its composition, pose, outfit and props. Image 2 is ONLY the drawing-style reference: "
                "copy its line art, screentone shading, flat colours, face and eye drawing style exactly - but not its pose, outfit or composition.") + '\n\n' if sref else ''
        prompt = (head.replace('Do nothing', 'Use the attached image as the source to redraw. Do nothing') + note
                  + f"Redraw this game illustration ({job['what']}) in a completely new art style, keeping the same composition: the same objects and figures in the same places, "
                  "the same sizes and proportions, the same camera angle and perspective, the same silhouettes, the same amount of empty space. UI elements are laid over it at fixed positions, "
                  f"so nothing may move. The padded empty margins around the original picture should simply be continued naturally. Output: {RATIOS[ratio]}.\n\n"
                  + (CHARACTER + '\n\n' if job.get('character') else '') + style + '\n' + extra + ('\n' + TRANSPARENT if alpha else ''))
        imgs = ['--image', ref] + sref
    open(os.path.join(WORK, 'log', name + '.prompt.txt'), 'w', encoding='utf-8').write(prompt)
    t0 = time.time(); files = []
    for _ in range(2):
        p = subprocess.run([CODEX, 'exec', '--skip-git-repo-check', '-C', WORK, '-s', 'read-only', '-c', 'model_reasoning_effort="low"'] + imgs + ['-'],
                           input=prompt, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=600)
        log = (p.stdout or '') + '\n' + (p.stderr or '')
        open(os.path.join(WORK, 'log', name + '.log'), 'w', encoding='utf-8').write(log)
        m = re.search(r'session id: ([0-9a-f-]+)', log)
        files = sorted(glob.glob(os.path.join(GEN, m.group(1), '*.png'))) if m else []
        if files: break
    if not files: print(f'[{idx}] {src}: Codex не вернул картинку'); return None
    raw = os.path.join(WORK, 'raw', name + '.png'); shutil.copy(files[-1], raw)
    g = Image.open(raw); gw, gh = g.size
    if fresh:  # вписать предмет в холст старой картинки по прозрачности
        g = g.convert('RGBA'); bb = g.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox() or (0, 0, gw, gh)
        obj = g.crop(bb); W, H = im.size; mg = job.get('margin', 0.04)
        k = min(W * (1 - 2 * mg) / obj.width, H * (1 - 2 * mg) / obj.height)
        obj = obj.resize((max(1, round(obj.width * k)), max(1, round(obj.height * k))), Image.LANCZOS)
        res = Image.new('RGBA', (W, H), (0, 0, 0, 0)); res.alpha_composite(obj, ((W - obj.width) // 2, (H - obj.height) // 2))
    else:
        x0, y0, x1, y1 = round(box[0] * gw), round(box[1] * gh), round(box[2] * gw), round(box[3] * gh)
        if job.get('character') and alpha:
            # у проводницы голова у самого верха старого холста, а генератор дорисовывает макушку выше него —
            # кадр сдвигаем вверх (насколько хватает холста), иначе в игре темя срезано ровной линией
            bb = g.convert('RGBA').getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
            if bb and bb[1] < y0 + 4: dy = min(y0, y0 - bb[1] + 6); y0 -= dy; y1 -= dy
        res = g.crop((x0, y0, x1, y1)).resize(im.size, Image.LANCZOS)
    if alpha and not has_alpha(res): print(f'[{idx}] {src}: фон не прозрачный — проверь')
    out = os.path.join(WORK, 'out', src); os.makedirs(os.path.dirname(out), exist_ok=True)
    if src.endswith('.jpg'): res.convert('RGB').save(out, 'JPEG', quality=88)
    else: (res if alpha else res.convert('RGB')).save(out, 'WEBP', quality=90, method=6)
    print(f'[{idx}] {src}: готово за {round(time.time() - t0)} с', flush=True)
    return out

def install(jobs):
    """Скопировать готовое в public/: прозрачное — webp q90, большие фоны — q72 (скринтон плохо сжимается)."""
    for j in jobs:
        out = os.path.join(WORK, 'out', j['src'])
        if not os.path.exists(out): continue
        im = Image.open(out); dst = os.path.join(PUB, j['src'])
        if im.mode == 'RGBA' or os.path.getsize(out) < 120 * 1024: shutil.copyfile(out, dst)
        elif j['src'].endswith('.jpg'): im.convert('RGB').save(dst, 'JPEG', quality=82, optimize=True)
        else: im.convert('RGB').save(dst, 'WEBP', quality=72, method=6)
        print('в игре:', j['src'])

if __name__ == '__main__':
    jobs = json.load(open(sys.argv[1], encoding='utf-8'))
    only = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--only=')), None)
    par = int(next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--par=')), 6))
    if only: jobs = [j for j in jobs if any(o in j['src'] for o in only.split(','))]
    if '--install' in sys.argv: install(jobs); sys.exit()
    print(len(jobs), 'картинок, параллельно', par, '· Codex:', CODEX, '· папка:', WORK, flush=True)
    with ThreadPoolExecutor(par) as ex:
        list(ex.map(lambda a: run(*a), [(j, i + 1) for i, j in enumerate(jobs)]))
