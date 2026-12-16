# Нагрузка вкладки «Ёлка» у моделей на стенде репозитория. Стенд поднят на исходной вкладке:
#   node stand/start.mjs 8995   и   node models/use.mjs base
# Запуск: python bench/measure.py [порт] [модели через запятую | all] [--fair] [--rounds N]
# Каждая модель подставляется в ответы браузеру (файлы её папки в models/ вместо /newyear.js, /skin.css, /i18n-en.js, /sound.js),
# сервер и база общие. 175 игрушек, процессор ×4 (CDP), окно → вкладка «Ёлка» → 6 с → 10 с покоя:
#   главный поток — ΔTaskDuration из Performance.getMetrics, мс в секунду; скрипты — ΔScriptDuration;
#   перерисовки — события LayerTree.layerPainted; идущие анимации — document.getAnimations().
# --fair — перед окном ждать 30 с: игра в свободные промежутки готовит спрайты боя (prepareSprites), и без ожидания
#   замер ловит её, а не ёлку (так у Astra 6.3 max вышло «69 против 6» вместо «2,4 против 13»).
import json, re, statistics, subprocess, sys
from collections import Counter
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'models'
FILES = ['newyear.js', 'skin.css', 'i18n-en.js', 'sound.js']
args = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = args[0] if args else '8995'
pick = args[1] if len(args) > 1 else 'all'
names = sorted(d.name for d in MODELS.iterdir() if d.is_dir() and any((d / f).exists() for f in FILES))
if pick != 'all': names = [n for n in pick.split(',') if n in names]
FAIR = '--fair' in sys.argv
ROUNDS = int(sys.argv[sys.argv.index('--rounds') + 1]) if '--rounds' in sys.argv else 1

def open_tree(b, name):
    t = b.new_context(viewport=dict(width=390, height=844), device_scale_factor=1, is_mobile=True, has_touch=True, service_workers='block').new_page()
    t.add_init_script("""localStorage.uwuFx='full';localStorage['uwuNyLit:7471']='99';localStorage['uwuNyPath:7471']='99999';
      localStorage['uwuNyTree:7471']='175';localStorage['uwuNyTr:7471']=JSON.stringify({n:175,lv:2});localStorage['uwuNyTreeToys:7471']='175';""")
    for f in FILES:
        src = MODELS / name / f
        if name != 'base' and src.exists():
            body, kind = src.read_bytes(), 'text/css' if f.endswith('.css') else 'text/javascript'
            t.route(re.compile('/' + re.escape(f) + r'(\?.*)?$'), lambda r, body=body, kind=kind: r.fulfill(status=200, body=body, headers={'content-type': kind + '; charset=utf-8', 'cache-control': 'no-store'}))
    t.errs = []
    t.on('pageerror', lambda e: t.errs.append(str(e)[:120]))
    t.on('console', lambda m: t.errs.append(m.text[:120]) if m.type == 'error' else None)
    t.goto(f'http://localhost:{PORT}/?u=7471', wait_until='domcontentloaded')
    t.wait_for_selector('.ny-plate', timeout=40000); t.wait_for_timeout(30000 if FAIR else 1000)
    t.locator('.ny-plate').scroll_into_view_if_needed(); t.locator('.ny-plate').click()
    t.wait_for_selector('#overlay [role=tab]', timeout=20000); t.wait_for_timeout(900)
    t.locator('#overlay [role=tab]').nth(3).click(); t.wait_for_timeout(6000)
    return t

def measure(t):
    cdp = t.context.new_cdp_session(t)
    cdp.send('Performance.enable'); cdp.send('LayerTree.enable')
    paints = []
    cdp.on('LayerTree.layerPainted', lambda e: paints.append(1))
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    m0 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    t.wait_for_timeout(10000)
    m1 = {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1})
    dt = m1['Timestamp'] - m0['Timestamp']
    anims = t.evaluate("document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.id || a.animationName || 'waapi')")
    return {'main': round((m1['TaskDuration'] - m0['TaskDuration']) / dt * 1000, 2), 'script': round((m1['ScriptDuration'] - m0['ScriptDuration']) / dt * 1000, 2),
            'paints': len(paints), 'anims': dict(Counter(anims)), 'nodes': t.evaluate("document.querySelectorAll('#overlay .ny-body *').length"), 'errors': len(t.errs)}

subprocess.run(['node', str(ROOT / 'stand' / 'set-tree.mjs'), '175', '0'], capture_output=True)
out = {n: [] for n in names}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--enable-gpu', '--use-angle=d3d11'])
    for r in range(ROUNDS):
        for n in names:
            t = open_tree(b, n)
            out[n].append(measure(t))
            t.context.close()
    b.close()
print(f"{'прогрев 30 с' if FAIR else 'обычный замер'} · порт {PORT} · прогонов {ROUNDS}")
for n, rs in out.items():
    ms = [x['main'] for x in rs]
    print(f"{n}: главный поток {ms} мс/с (медиана {statistics.median(ms)}), скрипты {[x['script'] for x in rs]}, перерисовок {[x['paints'] for x in rs]}, "
          f"элементов {rs[0]['nodes']}, ошибок консоли {rs[0]['errors']}, идут: {rs[0]['anims']}")
json.dump(out, open(ROOT / 'bench' / f"last-{'fair' if FAIR else 'plain'}.json", 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
