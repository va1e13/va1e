"""Лёгкие копии артов карт для игроков (их отдаёт artInfo в server/cards.js):
  public/cards/web/<id>.webp     — webp q95 в размер оригинала, но не шире FULL_W (в ~5 раз легче PNG, на глаз не отличить);
  public/cards/web/sm/<id>.webp  — 400 px по ширине, q90: мелкие карты (коллекция, десятка, команда, бой).
FULL_W (30.11.2026, арты «Геншин Импакт»): все прежние копии — 832 px по ширине (оригиналы NovelAI 832×1216 / 832×1280,
медиана копии 279 КБ). Оригиналы Геншина — вдвое крупнее (1664×2432), и копия в их размер весила 0,6–1,1 МБ: десятка
таких в открытии набора — до 10 МБ. Оригинал крупнее ужимается до 832 px, сам он в папке остаётся как был.
То же для второго арта в public/cards/alt/. Делает только недостающие копии; --all — пересобрать все.
Админка бота с 09.11.2026 делает копии сама сразу после загрузки (ffmpeg, ffmpegCopies в server/admin.js).
Скрипт — для пачки артов, положенных в папку руками, или чтобы пересобрать всё:
    python tools/art-copies.py
Нужен Pillow (pip install pillow)."""
import os, sys
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'cards')
SMALL_W = 400
FULL_W = 832


def copies(slot_dir, rebuild=False):
    made = 0
    web, small = os.path.join(slot_dir, 'web'), os.path.join(slot_dir, 'web', 'sm')
    os.makedirs(small, exist_ok=True)
    for f in sorted(os.listdir(slot_dir)):
        name, ext = os.path.splitext(f)
        if ext.lower() not in ('.png', '.jpg', '.jpeg', '.webp') or not os.path.isfile(os.path.join(slot_dir, f)):
            continue
        full, sm = os.path.join(web, name + '.webp'), os.path.join(small, name + '.webp')
        if not rebuild and os.path.exists(full) and os.path.exists(sm):
            continue
        im = Image.open(os.path.join(slot_dir, f))
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
        if rebuild or not os.path.exists(full):
            big = im.resize((FULL_W, round(im.height * FULL_W / im.width)), Image.LANCZOS) if im.width > FULL_W else im
            big.save(full, 'WEBP', quality=95, method=6)
        if rebuild or not os.path.exists(sm):
            h = round(im.height * SMALL_W / im.width)
            im.resize((SMALL_W, h), Image.LANCZOS).save(sm, 'WEBP', quality=90, method=6)
        made += 1
        print(os.path.relpath(full, ROOT), '+ sm')
    return made


if __name__ == '__main__':
    rebuild = '--all' in sys.argv
    n = copies(ROOT, rebuild) + copies(os.path.join(ROOT, 'alt'), rebuild)
    print(f'готово: {n} арт(ов)')
