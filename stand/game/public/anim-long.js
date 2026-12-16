// «Длинное ведение» частиц эффектов боя (20.11.2026, нагрев; docs/perf-2026-11-20.md, «Третья часть»).
//
// Зачем. Последние ~40 мс каждой конечной анимации браузер считает на главном потоке каждый кадр, а после конца элемент
// убирается — ещё кадр со стилями, раскладкой и пересборкой слоёв. У пачки частиц концы в разное время, и эти «окна
// концовок» сливаются в сплошную работу (docs/perf-2026-11-11.md). Частице, которая к концу прозрачна, конец не нужен:
// её можно вести анимацией подлиннее, где после прежнего конца значения просто стоят (она невидима), и убирать пачкой.
//
// Что делает stretch. Переписывает ключи и время так, чтобы до прежнего конца (duration) значения в каждый момент были
// теми же самыми, а дальше стояли на последнем ключе ещё extra мс:
//   — общая кривая linear: доли ключей умножаются на duration / (duration + extra), кривые отдельных ключей остаются;
//   — общая кривая cubic-bezier и два ключа: кривая переезжает в первый ключ (один отрезок — то же самое);
//   — общая кривая cubic-bezier и три ключа и больше: общая кривая «режется» по ключам — у каждого отрезка своя
//     cubic-bezier, кусок общей (кусок кривой Безье — снова кривая Безье, считается точно), а доля ключа — момент, когда
//     общая кривая доходит до его прежней доли.
// Всё остальное (повторы, обратный ход, сложение, ступенчатые кривые, ключи с разным набором свойств, кривая с выбросом
// при трёх ключах и больше, конец не прозрачный) — null: вызывающий ведёт анимацию по-старому.
//
// Здесь только арифметика, без страницы: модуль проверяется тестом (test/anim-long.test.js — значения до и после
// сверяются по времени на тысячах случаев).

const NAMED = { ease: [0.25, 0.1, 0.25, 1], 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };
const NUM = '\\s*(-?(?:\\d+\\.?\\d*|\\.\\d+)(?:e-?\\d+)?)\\s*';
const BEZ_RE = new RegExp(`^cubic-bezier\\(${NUM},${NUM},${NUM},${NUM}\\)$`);
const SKIP = new Set(['offset', 'easing', 'composite']);

// кривая: null — linear, [x1, y1, x2, y2] — cubic-bezier, undefined — не умеем (steps и прочее)
export function parseEasing(e) {
  if (e == null || e === 'linear') return null;
  if (typeof e !== 'string') return undefined;
  const s = e.trim();
  if (s === 'linear') return null;
  if (NAMED[s]) return NAMED[s];
  const m = s.match(BEZ_RE);
  if (!m) return undefined;
  const v = m.slice(1).map(Number);
  if (!v.every(Number.isFinite) || v[0] < 0 || v[0] > 1 || v[2] < 0 || v[2] > 1) return undefined;
  return v;
}
const fmt = (x) => String(Number(x.toFixed(10)));
const bezStr = (b) => `cubic-bezier(${fmt(b[0])}, ${fmt(b[1])}, ${fmt(b[2])}, ${fmt(b[3])})`;

// доли ключей, как их считает браузер: первая 0, последняя 1, пропущенные — поровну между соседними заданными
export function offsetsOf(frames) {
  const n = frames.length, o = new Array(n);
  for (let i = 0; i < n; i++) {
    const v = frames[i].offset;
    if (v == null) o[i] = null;
    else if (typeof v !== 'number' || !(v >= 0 && v <= 1)) return null;
    else o[i] = v;
  }
  if (o[0] === null) o[0] = 0;
  if (o[n - 1] === null) o[n - 1] = 1;
  let last = 0;
  for (let i = 0; i < n; i++) if (o[i] !== null) { if (o[i] < last) return null; last = o[i]; }
  for (let i = 1; i < n - 1; i++) {
    if (o[i] !== null) continue;
    let j = i;
    while (o[j] === null) j++;
    const a = o[i - 1], b = o[j];
    for (let k = i; k < j; k++) o[k] = a + ((b - a) * (k - i + 1)) / (j - i + 1);
    i = j;
  }
  return o;
}

// кривая Безье (0,0) (x1,y1) (x2,y2) (1,1): точка по параметру s и «полярная форма» — контрольные точки куска [a, b]
const lerp = (p, q, t) => p + (q - p) * t;
const blossom = (c0, c1, c2, c3, u, v, w) => {
  const a0 = lerp(c0, c1, u), a1 = lerp(c1, c2, u), a2 = lerp(c2, c3, u);
  return lerp(lerp(a0, a1, v), lerp(a1, a2, v), w);
};
const bx = (b, s) => blossom(0, b[0], b[2], 1, s, s, s);
const by = (b, s) => blossom(0, b[1], b[3], 1, s, s, s);
// y растёт на всём [0, 1] (без выброса и возврата): только тогда у каждой доли один момент
function monotoneY(b) {
  const c0 = b[1], c1 = b[3] - b[1], c2 = 1 - b[3];
  return c0 >= 0 && c2 >= 0 && (c1 >= 0 || c1 * c1 <= c0 * c2);
}
// параметр s, при котором y(s) = v (y растёт): делением пополам
function solveY(b, v) {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  let lo = 0, hi = 1;
  for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (by(b, mid) < v) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// кусок кривой b между параметрами sa и sb как своя cubic-bezier (приведённая к единичному квадрату) или null
function subArc(b, sa, sb) {
  const q0x = bx(b, sa), q3x = bx(b, sb), q0y = by(b, sa), q3y = by(b, sb);
  const dx = q3x - q0x, dy = q3y - q0y;
  if (!(dx > 1e-12) || !(dy > 1e-12)) return null;
  let x1 = (blossom(0, b[0], b[2], 1, sa, sa, sb) - q0x) / dx, x2 = (blossom(0, b[0], b[2], 1, sa, sb, sb) - q0x) / dx;
  const y1 = (blossom(0, b[1], b[3], 1, sa, sa, sb) - q0y) / dy, y2 = (blossom(0, b[1], b[3], 1, sa, sb, sb) - q0y) / dy;
  if (x1 < -1e-9 || x1 > 1 + 1e-9 || x2 < -1e-9 || x2 > 1 + 1e-9) return null; // такую cubic-bezier CSS не примет
  x1 = Math.min(1, Math.max(0, x1)); x2 = Math.min(1, Math.max(0, x2));
  return [x1, y1, x2, y2];
}

const propsOf = (f) => Object.keys(f).filter((k) => !SKIP.has(k));
const isLinear = (e) => e == null || e === 'linear';
const bare = (f) => { const r = {}; for (const k in f) if (!SKIP.has(k)) r[k] = f[k]; return r; };

// frames, opts — как у Element.animate (opts.duration — число мс); extra — сколько мс держать конец.
// Ответ: { frames, opts, end } — новые ключи и время; end — прежний конец в часах анимации (delay + duration). Или null.
export function stretch(frames, opts, extra) {
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > 40 || !opts) return null;
  const d = opts.duration;
  if (typeof d !== 'number' || !(d > 0) || !Number.isFinite(d) || !(extra > 0)) return null;
  if ((opts.iterations ?? 1) !== 1 || (opts.direction ?? 'normal') !== 'normal' || opts.iterationStart || opts.endDelay
    || (opts.composite ?? 'replace') !== 'replace' || (opts.iterationComposite ?? 'replace') !== 'replace' || opts.pseudoElement || opts.timeline) return null;
  if (opts.delay != null && (typeof opts.delay !== 'number' || !Number.isFinite(opts.delay))) return null;
  const n = frames.length, lastF = frames[n - 1];
  for (const f of frames) if (!f || typeof f !== 'object' || f.composite != null) return null;
  if (!(lastF.opacity === 0 || lastF.opacity === '0')) return null; // конец должен быть невидим: иначе частицу нельзя держать
  const O = offsetsOf(frames);
  if (!O || O[0] !== 0 || O[n - 1] !== 1) return null;
  const all = new Set(frames.flatMap(propsOf));
  const has = (f) => { const p = propsOf(f); return p.length === all.size; };
  if (!has(frames[0]) || !has(lastF)) return null; // свойства нет в первом или последнем ключе — браузер достраивает ключ сам
  const G = parseEasing(opts.easing);
  if (G === undefined) return null;
  for (const f of frames) if (f.easing != null && parseEasing(f.easing) === undefined) return null;
  const D = d + extra, k = d / D;
  let out;
  if (G === null) {
    out = frames.map((f, i) => ({ ...f, offset: O[i] * k })); // кривые ключей — как были
  } else {
    if (!frames.every(has) || !frames.every((f) => isLinear(f.easing))) return null;
    if (n === 2) {
      out = [{ ...bare(frames[0]), offset: 0, easing: bezStr(G) }, { ...bare(frames[1]), offset: k }];
    } else {
      if (!monotoneY(G)) return null;
      const S = O.map((v) => solveY(G, v));
      out = [];
      for (let i = 0; i < n; i++) {
        const f = { ...bare(frames[i]), offset: bx(G, S[i]) * k };
        if (i < n - 1 && O[i + 1] > O[i]) {
          const arc = subArc(G, S[i], S[i + 1]);
          if (!arc) return null;
          f.easing = bezStr(arc);
        }
        out.push(f);
      }
    }
  }
  // последний прежний ключ стоит на доле k; дальше значения те же до конца
  if (out[n - 1].easing != null) delete out[n - 1].easing;
  out[n - 1].offset = k;
  out.push({ ...bare(lastF), offset: 1 });
  for (let i = 1; i < out.length; i++) if (!(out[i].offset >= out[i - 1].offset)) return null;
  const fill = opts.fill === 'backwards' || opts.fill === 'both' ? 'both' : 'forwards';
  return { frames: out, opts: { ...opts, duration: D, easing: 'linear', fill }, end: (opts.delay || 0) + d };
}
