"""python tools/vector-art.py — пересобрать векторы.
Векторные (SVG) рамки профиля в атласах той же сетки (плитка 240x360) и боевые спрайты: щит, аура, красный росчерк.
Манга-стиль: контур тушью, плоская заливка, мотив темы по углам и герб сверху."""
import math, os, sys
sys.stdout.reconfigure(encoding='utf-8')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'visuals')
INK = '#120821'

def f(v): return f'{v:.1f}'.rstrip('0').rstrip('.')

# ---------- мотивы (рисуются вокруг 0,0 размером s; цвет c, свет l) ----------
def m_star4(s, c, l):
    k = s * 0.3
    return f'<path d="M0 {f(-s)}Q{f(k * .5)} {f(-k * .5)} {f(s)} 0Q{f(k * .5)} {f(k * .5)} 0 {f(s)}Q{f(-k * .5)} {f(k * .5)} {f(-s)} 0Q{f(-k * .5)} {f(-k * .5)} 0 {f(-s)}Z" fill="{l}"/>'
def m_star5(s, c, l):
    pts = []
    for i in range(10):
        r = s if i % 2 == 0 else s * 0.45; a = -math.pi / 2 + i * math.pi / 5
        pts.append(f'{f(r * math.cos(a))},{f(r * math.sin(a))}')
    return f'<polygon points="{" ".join(pts)}" fill="{l}"/>'
def m_heart(s, c, l):
    return f'<path d="M0 {f(s * .9)}C{f(-s * 1.2)} {f(s * .1)} {f(-s * .9)} {f(-s * .9)} 0 {f(-s * .35)}C{f(s * .9)} {f(-s * .9)} {f(s * 1.2)} {f(s * .1)} 0 {f(s * .9)}Z" fill="{l}"/>'
def m_leaf(s, c, l):
    return (f'<path d="M0 {f(-s)}Q{f(s * .75)} 0 0 {f(s)}Q{f(-s * .75)} 0 0 {f(-s)}Z" fill="{l}"/>'
            f'<path d="M0 {f(-s * .7)}V{f(s * .7)}" stroke="{c}" stroke-width="{f(s * .14)}" fill="none"/>')
def m_flower(s, c, l):
    out = ''
    for i in range(5):
        a = -math.pi / 2 + i * 2 * math.pi / 5
        out += f'<ellipse cx="{f(math.cos(a) * s * .5)}" cy="{f(math.sin(a) * s * .5)}" rx="{f(s * .42)}" ry="{f(s * .42)}" fill="{l}"/>'
    return out + f'<circle r="{f(s * .26)}" fill="{c}"/>'
def m_snow(s, c, l):
    out = ''
    for i in range(3):
        a = i * math.pi / 3
        dx, dy = math.cos(a) * s, math.sin(a) * s
        out += f'<path d="M{f(-dx)} {f(-dy)}L{f(dx)} {f(dy)}" stroke="{l}" stroke-width="{f(s * .28)}" stroke-linecap="round"/>'
    return out
def m_sun(s, c, l):
    out = ''
    for i in range(8):
        a = i * math.pi / 4
        out += f'<path d="M{f(math.cos(a) * s * .62)} {f(math.sin(a) * s * .62)}L{f(math.cos(a) * s)} {f(math.sin(a) * s)}" stroke="{l}" stroke-width="{f(s * .2)}" stroke-linecap="round"/>'
    return out + f'<circle r="{f(s * .45)}" fill="{l}"/>'
def m_cloud(s, c, l):
    return (f'<circle cx="{f(-s * .45)}" cy="{f(s * .15)}" r="{f(s * .42)}" fill="{l}"/><circle cx="{f(s * .1)}" cy="{f(-s * .15)}" r="{f(s * .55)}" fill="{l}"/>'
            f'<circle cx="{f(s * .6)}" cy="{f(s * .2)}" r="{f(s * .38)}" fill="{l}"/><rect x="{f(-s * .85)}" y="{f(s * .1)}" width="{f(s * 1.8)}" height="{f(s * .5)}" rx="{f(s * .25)}" fill="{l}"/>')
def m_wave(s, c, l):
    return (f'<path d="M{f(-s)} {f(s * .2)}Q{f(-s * .5)} {f(-s * .7)} 0 {f(s * .2)}T{f(s)} {f(s * .2)}" stroke="{l}" stroke-width="{f(s * .32)}" fill="none" stroke-linecap="round"/>')
def m_crescent(s, c, l):
    return f'<path d="M{f(s * .3)} {f(-s)}A{f(s)} {f(s)} 0 1 0 {f(s * .3)} {f(s)}A{f(s * .78)} {f(s * .78)} 0 1 1 {f(s * .3)} {f(-s)}Z" fill="{l}"/>'
def m_swirl(s, c, l):
    pts = []
    for i in range(40):
        t = i / 39 * 2.6 * math.pi; r = s * (0.1 + 0.9 * i / 39)
        pts.append(f'{f(r * math.cos(t))} {f(r * math.sin(t))}')
    return f'<path d="M{"L".join(pts)}" stroke="{l}" stroke-width="{f(s * .26)}" fill="none" stroke-linecap="round"/>'
def m_eye(s, c, l):
    return (f'<path d="M{f(-s)} 0Q0 {f(-s * .9)} {f(s)} 0Q0 {f(s * .9)} {f(-s)} 0Z" fill="{l}"/><circle r="{f(s * .32)}" fill="{c}"/>')
def m_grapes(s, c, l):
    out = ''
    for (x, y, r) in ((-.4, -.5, .32), (.4, -.5, .32), (0, -.05, .34), (-.3, .45, .28), (.3, .45, .28), (0, .85, .2)):
        out += f'<circle cx="{f(x * s)}" cy="{f(y * s)}" r="{f(r * s)}" fill="{l}"/>'
    return out
def m_wings(s, c, l):
    w = f'<path d="M0 0C{f(s * .3)} {f(-s * .9)} {f(s * 1.1)} {f(-s * .9)} {f(s * 1.2)} {f(-s * .2)}C{f(s * .9)} {f(-s * .1)} {f(s * .8)} {f(s * .25)} {f(s * .5)} {f(s * .3)}C{f(s * .3)} {f(s * .35)} {f(s * .1)} {f(s * .2)} 0 0Z" fill="{l}"/>'
    return w + w.replace('<path ', '<path transform="scale(-1 1)" ')
def m_saw(s, c, l):
    pts = [f'{f(-s)},{f(s * .3)}']
    for i in range(5):
        x0 = -s + i * s * .4
        pts += [f'{f(x0 + s * .2)},{f(-s * .5)}', f'{f(x0 + s * .4)},{f(s * .3)}']
    return f'<polygon points="{" ".join(pts)}" fill="{l}"/>'
def m_bolt(s, c, l):
    return f'<path d="M{f(s * .2)} {f(-s)}L{f(-s * .55)} {f(s * .1)}H{f(-s * .05)}L{f(-s * .25)} {f(s)}L{f(s * .55)} {f(-s * .15)}H{f(s * .05)}Z" fill="{l}"/>'
def m_flame(s, c, l):
    return f'<path d="M0 {f(-s)}C{f(s * .55)} {f(-s * .35)} {f(s * .85)} {f(s * .1)} {f(s * .55)} {f(s * .65)}C{f(s * .35)} {f(s)} {f(-s * .35)} {f(s)} {f(-s * .55)} {f(s * .65)}C{f(-s * .85)} {f(s * .1)} {f(-s * .25)} {f(-s * .2)} 0 {f(-s)}Z" fill="{l}"/>'
def m_crown(s, c, l):
    return f'<path d="M{f(-s)} {f(s * .6)}L{f(-s)} {f(-s * .5)}L{f(-s * .45)} 0L0 {f(-s * .8)}L{f(s * .45)} 0L{f(s)} {f(-s * .5)}L{f(s)} {f(s * .6)}Z" fill="{l}"/>'
def m_laurel(s, c, l):
    out = ''
    for side in (-1, 1):
        for i in range(3):
            y = s * (.5 - i * .5); x = side * s * (.35 + i * .12)
            out += f'<ellipse cx="{f(x)}" cy="{f(y)}" rx="{f(s * .18)}" ry="{f(s * .36)}" transform="rotate({side * (25 + i * 10)} {f(x)} {f(y)})" fill="{l}"/>'
    return out
def m_compass(s, c, l):
    return f'<circle r="{f(s * .95)}" fill="none" stroke="{l}" stroke-width="{f(s * .16)}"/>' + m_star4(s * .8, c, l)

MOTIF = {'star4': m_star4, 'star5': m_star5, 'heart': m_heart, 'leaf': m_leaf, 'flower': m_flower, 'snow': m_snow, 'sun': m_sun, 'cloud': m_cloud,
         'wave': m_wave, 'crescent': m_crescent, 'swirl': m_swirl, 'eye': m_eye, 'grapes': m_grapes, 'wings': m_wings, 'saw': m_saw, 'bolt': m_bolt,
         'flame': m_flame, 'crown': m_crown, 'laurel': m_laurel, 'compass': m_compass}

import re
def inked(content, s):
    """Мотив с контуром тушью: под каждым элементом — его копия тушью, толще (линии) или с обводкой (фигуры)."""
    sw = max(2.2, s * .28)
    def under(m):
        tag, attrs = m.group(1), m.group(2)
        a = dict(re.findall(r'([\w-]+)="([^"]*)"', attrs))
        line = a.get('fill') == 'none'
        w = float(a.get('stroke-width', 0) or 0)
        a.update({'stroke': INK, 'stroke-width': f(w + sw if line else sw), 'stroke-linejoin': 'round', 'stroke-linecap': 'round'})
        if not line: a['fill'] = INK
        a.pop('fill-opacity', None); a.pop('stroke-opacity', None)
        return '<' + tag + ' ' + ' '.join(f'{k}="{v}"' for k, v in a.items()) + '/>'
    return re.sub(r'<(path|polygon|circle|ellipse|rect)\s([^>]*?)/>', under, content) + content

def frame_tile(x0, y0, main, light, accent, motif):
    """Рамка в плитке 240x360. Слой рамки в CSS — 124% x 124% карты по центру, поэтому карта в плитке занимает
    прямоугольник CX..CX+CW, CY..CY+CH: лента идёт ровно по её краю (половина снаружи, половина на кромке карты),
    уголки, герб, камешки — на самом крае."""
    W, H = 240, 360
    CW, CH = W / 1.24, H / 1.24
    CX, CY = (W - CW) / 2, (H - CH) / 2
    R = 20  # скругление карты (~10% ширины)
    g = [f'<g transform="translate({x0} {y0})">']
    def rect(d, rx, color, sw, extra=''):
        return f'<rect x="{f(CX - d)}" y="{f(CY - d)}" width="{f(CW + 2 * d)}" height="{f(CH + 2 * d)}" rx="{f(rx)}" fill="none" stroke="{color}" stroke-width="{sw}"{extra}/>'
    g += [rect(0, R, INK, 15), rect(0, R, main, 9),
          rect(0, R, light, 1.5, ' stroke-dasharray="7 6" stroke-opacity=".85"'),
          rect(-8.5, R - 7, INK, 2.6), rect(-8.5, R - 7, light, 1.2),
          rect(9.5, R + 9, light, 1.4, ' stroke-opacity=".9"')]
    fn = MOTIF[motif]
    for (cx, cy) in ((CX + 2, CY + 2), (CX + CW - 2, CY + 2), (CX + 2, CY + CH - 2), (CX + CW - 2, CY + CH - 2)):
        g.append(f'<g transform="translate({f(cx)} {f(cy)})"><circle r="12.5" fill="{main}" stroke="{INK}" stroke-width="3.2"/>' + inked(fn(8, main, light), 8) + '</g>')
    g.append(f'<g transform="translate({f(W / 2)} {f(CY)})"><path d="M0 -21L27 0L0 21L-27 0Z" fill="{accent}" stroke="{INK}" stroke-width="3.6" stroke-linejoin="round"/>'
             + inked(fn(12.5, accent, light), 12.5) + '</g>')
    g.append(f'<g transform="translate({f(W / 2)} {f(CY + CH)})"><path d="M0 -9L12 0L0 9L-12 0Z" fill="{accent}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/></g>')
    for sx in (CX, CX + CW):
        g.append(f'<path transform="translate({f(sx)} {f(H / 2)})" d="M0 -12L7 0L0 12L-7 0Z" fill="{accent}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>')
    g.append('</g>')
    return ''.join(g)

ATLASES = {
    'frames-islands-cards': (4, 2, [  # rookie beach neon sakura / ice oasis sky olympus
        ('#7ccf6a', '#eaffd9', '#ffd27a', 'leaf'), ('#3fc8c0', '#e0fffb', '#ffe0a3', 'wave'), ('#ff4fd8', '#bff6ff', '#3fe0ff', 'bolt'), ('#ff9cc8', '#fff0f7', '#ffd27a', 'flower'),
        ('#8fd3ff', '#f2fbff', '#d8f0ff', 'snow'), ('#f2b25c', '#fff3dc', '#4fd1c5', 'sun'), ('#b7a6ff', '#ffffff', '#ffd27a', 'cloud'), ('#ffd27a', '#fffaf0', '#ffffff', 'laurel')]),
    'frames-verses-cards': (5, 2, [  # onepiece naruto bleach jjk kny / aot csm sxf opm ft
        ('#e4573d', '#ffe9d6', '#ffd27a', 'compass'), ('#ff8a3d', '#fff0dd', '#ffd27a', 'swirl'), ('#e8eef7', '#ffffff', '#9ad8ff', 'crescent'), ('#8a5cff', '#efe6ff', '#ff5fa8', 'eye'),
        ('#b98cff', '#f6edff', '#7bd389', 'grapes'), ('#8f9a5a', '#f1f3dc', '#ffd27a', 'wings'), ('#e0303e', '#ffe3e5', '#c9c9d1', 'saw'), ('#4fb07a', '#e3ffef', '#ff9fc8', 'heart'),
        ('#ffd23f', '#fffbe0', '#ff5f4d', 'bolt'), ('#ff5d7a', '#ffe9ee', '#ffd27a', 'flame')]),
    'frames-champions-cards': (3, 1, [('#ffd27a', '#fffaf0', '#ff5fa8', 'crown'), ('#c98bff', '#fbf2ff', '#ffd27a', 'star5'), ('#e9b44c', '#fff7e0', '#7bd389', 'laurel')]),
}
for name, (cols, rows, tiles) in ATLASES.items():
    W, H = cols * 240, rows * 360
    body = ''.join(frame_tile((k % cols) * 240, (k // cols) * 360, *t) for k, t in enumerate(tiles))
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{body}</svg>'
    open(os.path.join(OUT, name + '.svg'), 'w', encoding='utf-8').write(svg)
    print(name, len(svg) // 1024, 'КБ')

# ---------- бой: щит Иконы (3:4), аура капитана (1:1), красный росчерк (2:1) ----------
dots = '<pattern id="t" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="2.5" r="1.6" fill="#d8f0ff" fill-opacity=".55"/></pattern>'
hexp = 'M150 16L282 92V308L150 384L18 308V92Z'
shield = (f'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400" viewBox="0 0 300 400"><defs>{dots}</defs>'
          f'<path d="{hexp}" fill="#9ad8ff" fill-opacity=".14"/><path d="{hexp}" fill="url(#t)"/>'
          f'<path d="{hexp}" fill="none" stroke="{INK}" stroke-width="17" stroke-linejoin="round"/>'
          f'<path d="{hexp}" fill="none" stroke="#9ad8ff" stroke-width="10" stroke-linejoin="round"/>'
          f'<path d="M150 31L268 99V301L150 369L32 301V99Z" fill="none" stroke="#f2fbff" stroke-width="2.5" stroke-linejoin="round" stroke-opacity=".9"/>'
          + ''.join(f'<g transform="translate({x} {y})"><path d="M0 -13L11 0L0 13L-11 0Z" fill="#f2fbff" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/></g>'
                    for x, y in ((150, 16), (282, 92), (282, 308), (150, 384), (18, 308), (18, 92))) + '</svg>')
open(os.path.join(OUT, 'skills/icon-shield.svg'), 'w', encoding='utf-8').write(shield)
aura = (f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">'
        f'<circle cx="200" cy="208" r="168" fill="none" stroke="{INK}" stroke-width="18"/><circle cx="200" cy="208" r="168" fill="none" stroke="#ffd27a" stroke-width="10"/>'
        f'<circle cx="200" cy="208" r="150" fill="none" stroke="#fff3c4" stroke-width="3" stroke-dasharray="10 9" stroke-opacity=".9"/>'
        + ''.join(f'<g transform="translate({f(200 + 168 * math.cos(a))} {f(208 + 168 * math.sin(a))})">' + inked(m_star4(15, '#ffd27a', '#fff6d8'), 15) + '</g>'
                  for a in (math.pi * .25, math.pi * .75, math.pi * 1.25, math.pi * 1.75))
        + f'<g transform="translate(200 40)">' + inked(m_crown(34, '#ffd27a', '#ffd27a'), 34) + '<circle cx="0" cy="8" r="6" fill="#ff5fa8" stroke="#120821" stroke-width="2.5"/></g></svg>')
open(os.path.join(OUT, 'skills/aura-halo.svg'), 'w', encoding='utf-8').write(aura)
slash = (f'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180" viewBox="0 0 360 180">'
         f'<path d="M8 120C90 112 200 84 352 40C250 100 140 132 8 120Z" fill="{INK}" stroke="{INK}" stroke-width="12" stroke-linejoin="round"/>'
         f'<path d="M8 120C90 112 200 84 352 40C250 100 140 132 8 120Z" fill="#ff4f6d"/>'
         f'<path d="M60 116C140 104 230 80 330 50C240 90 150 112 60 116Z" fill="#ffd0d8"/>'
         f'<path d="M20 146L110 136M40 160L150 147" stroke="{INK}" stroke-width="7" stroke-linecap="round"/><path d="M20 146L110 136M40 160L150 147" stroke="#ff4f6d" stroke-width="3" stroke-linecap="round"/></svg>')
open(os.path.join(OUT, 'attack-bold.svg'), 'w', encoding='utf-8').write(slash)
print('спрайты готовы')
