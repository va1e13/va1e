"""Голоса злодеев Испытаний и Бездны (sound.js `bossVoice`): выбранные дубли Fish Audio → public/sounds/bosses/<злодей>-<вид>.mp3.
Обработка — как у голосов эмоций (tools/emote-voices.py): тишина по краям срезается (порог −45 дБ, 30 мс до и 80 мс после),
громкость звучащей части — −18 дБ от полной шкалы, пик не выше −2 дБ, мягкие края 8/60 мс, MP3 моно 64 кбит/с.
Слишком длинное (смех Дофламинго) обрезается до `max` секунд с затуханием 0,35 с. Девять злодеев аниме говорят по-японски
(дубли — <папка>/raw-ja), Тарталья — по-английски (<папка>/raw): `LANG`. Реплики, голоса и почему выбраны эти дубли —
tools/prompts/boss-voices.md. Заменил файлы — подними ?v= в sound.js (`bossVoicesLoad`): они кэшируются навсегда.

    python tools/boss-voices.py <папка с raw/ и raw-ja/: <злодей>-<вид>-<n>.mp3> [--only злодей,злодей] [--out public/sounds/bosses] [--pick файл.json]
--pick — свой выбор поверх PICK: {"<злодей>:<вид>": n или {"n": n, "max": секунды}}"""
import sys, os, json, argparse, subprocess
sys.stdout.reconfigure(encoding='utf-8')
import numpy as np

# вид: atk1, atk2 — реплики удара (звучат через раз), skill — замах навыка, move — приём, shatter — разбитый морок Айзена.
# Номер — дубль; max — обрезать до стольких секунд. Выбор хозяина игры на слух (04.12.2026, страница выбора дублей —
# его строка в tools/prompts/boss-voices.md); смех Дофламинго — целиком, без тихого вдоха после него.
PICK = {
    'tartaglia': {'atk1': 4, 'atk2': 4, 'skill': 3, 'move': 1},
    'doflamingo': {'atk1': {'n': 3, 'max': 2.6}, 'atk2': 4, 'skill': 1, 'move': 1},
    'itachi': {'atk1': 4, 'atk2': 3, 'skill': 4, 'move': 3},
    'aizen': {'atk1': 1, 'atk2': 1, 'skill': 1, 'move': 4, 'shatter': 3},
    'sukuna': {'atk1': 2, 'atk2': 2, 'skill': 3, 'move': 1},
    'muzan': {'atk1': 2, 'atk2': 2, 'skill': 1, 'move': 4},
    'eren': {'atk1': 4, 'atk2': 4, 'skill': 2, 'move': 1},
    'aki': {'atk1': 2, 'atk2': 2, 'skill': 3, 'move': 2},
    'garou': {'atk1': 3, 'atk2': 3, 'skill': 2, 'move': 2},
    'zeref': {'atk1': 2, 'atk2': 3, 'skill': 4, 'move': 1},
}
# язык голоса: дубли берутся из <папка>/raw (en) или <папка>/raw-ja (ja)
LANG = {'tartaglia': 'en'}
SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('--only')
ap.add_argument('--out', default=os.path.join(HERE, '..', 'public', 'sounds', 'bosses'))
ap.add_argument('--pick')
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
if a.pick:
    for k, v in json.load(open(a.pick, encoding='utf-8')).items():
        boss, kind = k.split(':')
        PICK.setdefault(boss, {})[kind] = v


def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def db(v): return 20 * np.log10(max(v, 1e-9))


w = int(SR * 0.01)
total = 0
only = set(a.only.split(',')) if a.only else None
for boss, kinds in PICK.items():
    if only and boss not in only: continue
    for kind, v in kinds.items():
        n, mx = (v['n'], v.get('max')) if isinstance(v, dict) else (v, None)
        src = os.path.join(a.src, 'raw' if LANG.get(boss, 'ja') == 'en' else 'raw-ja', f'{boss}-{kind}-{n}.mp3')
        if not os.path.exists(src): print('нет', src); continue
        x = load(src)
        e = np.array([np.sqrt((x[k:k + w] ** 2).mean()) for k in range(0, len(x) - w, w)])
        on = np.where(e > 10 ** (-45 / 20))[0]
        y = x[max(0, on[0] * w - int(SR * 0.03)): min(len(x), (on[-1] + 1) * w + int(SR * 0.08))].copy()
        if mx and len(y) > mx * SR:  # обрезать и погасить: затухание 0,35 с к концу
            y = y[:int(mx * SR)].copy(); fo = int(SR * 0.35)
            y[-fo:] *= np.linspace(1, 0, fo) ** 1.5
        voiced = np.concatenate([y[k:k + w] for k in range(0, len(y) - w, w) if np.sqrt((y[k:k + w] ** 2).mean()) > 10 ** (-40 / 20)])
        y *= 10 ** ((-18 - db(np.sqrt((voiced ** 2).mean()))) / 20)
        pk = np.abs(y).max()
        if pk > 10 ** (-2 / 20): y *= 10 ** (-2 / 20) / pk
        fi, fo = int(SR * 0.008), int(SR * 0.06)
        y[:fi] *= np.linspace(0, 1, fi); y[-fo:] *= np.linspace(1, 0, fo)
        out = os.path.join(a.out, f'{boss}-{kind}.mp3')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', out],
                       input=y.astype(np.float32).tobytes(), check=True)
        total += os.path.getsize(out)
        print('%-10s %-7s дубль %d  %.2f с → %.2f с, пик %.1f дБ, %d КБ' % (boss, kind, n, len(x) / SR, len(y) / SR, db(np.abs(y).max()), os.path.getsize(out) // 1024))
print('всего %d КБ' % (total // 1024))
