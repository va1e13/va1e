"""Голоса эмоций в бою (sound.js `emote`): сырые MP3 из генератора → public/sounds/emotes/<id>.mp3.
Тишина по краям срезается (порог −45 дБ, 30 мс до и 80 мс после), громкость звучащей части выравнивается между звуками
(−18 дБ от полной шкалы, пик не выше −2 дБ), мягкие края 8/60 мс, MP3 моно 64 кбит/с (4–12 КБ). Заявки и голос —
tools/prompts/emote-voices.md. Заменил звуки — подними ?v= в sound.js (`emoteVoicesLoad`): они кэшируются навсегда.

    python tools/emote-voices.py <папка с сырыми <id>.mp3> [--out public/sounds/emotes]"""
import sys, os, argparse, subprocess
sys.stdout.reconfigure(encoding='utf-8')
import numpy as np

IDS = ['hi', 'laugh', 'wow', 'thumb', 'kiss', 'cry', 'angry', 'shock', 'clown', 'dislike',
       # набор акции «Сладкая тьма» (26.11.2026, хозяин игры: «и озвучку давай сделаем другую для этих эмодзи»)
       'goth-hi', 'goth-giggle', 'goth-heart', 'goth-boo', 'goth-tears', 'goth-pout',
       # набор акции «Дары Тейвата» (04.12.2026, хозяин игры: «анимируй стикеры через килинг и озвучь через фиш аудио»):
       # Fish Audio, голоса героинь «Геншина», дубли выбрал хозяин игры — tools/prompts/emote-voices.md
       'teyvat-hi', 'teyvat-giggle', 'teyvat-heart', 'teyvat-boo', 'teyvat-tears', 'teyvat-pout']
SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('--out', default=os.path.join(HERE, '..', 'public', 'sounds', 'emotes'))
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)

def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def db(v): return 20 * np.log10(max(v, 1e-9))
w = int(SR * 0.01)
for i in IDS:
    src = os.path.join(a.src, i + '.mp3')
    if not os.path.exists(src): print('нет', src); continue
    x = load(src)
    e = np.array([np.sqrt((x[k:k + w] ** 2).mean()) for k in range(0, len(x) - w, w)])
    on = np.where(e > 10 ** (-45 / 20))[0]
    y = x[max(0, on[0] * w - int(SR * 0.03)): min(len(x), (on[-1] + 1) * w + int(SR * 0.08))].copy()
    voiced = np.concatenate([y[k:k + w] for k in range(0, len(y) - w, w) if np.sqrt((y[k:k + w] ** 2).mean()) > 10 ** (-40 / 20)])
    y *= 10 ** ((-18 - db(np.sqrt((voiced ** 2).mean()))) / 20)
    pk = np.abs(y).max()
    if pk > 10 ** (-2 / 20): y *= 10 ** (-2 / 20) / pk
    fi, fo = int(SR * 0.008), int(SR * 0.06)
    y[:fi] *= np.linspace(0, 1, fi); y[-fo:] *= np.linspace(1, 0, fo)
    out = os.path.join(a.out, i + '.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', out],
                   input=y.astype(np.float32).tobytes(), check=True)
    print('%-8s %.2f с → %.2f с, пик %.1f дБ, %d КБ' % (i, len(x) / SR, len(y) / SR, db(np.abs(y).max()), os.path.getsize(out) // 1024))
