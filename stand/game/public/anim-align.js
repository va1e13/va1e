// Начала и концы анимаций появления — пачками: чистый расчёт (без страницы — его проверяет test/anim-align.test.js);
// применяет его fx.js (alignEntry). Зачем и почему вид не меняется — комментарий у alignEntry в fx.js и
// docs/perf-2026-11-20.md, «Пятая часть».
//
// Меняется только время анимации, ключи — те же. Исходная: задержка d, длительность D, общая кривая linear (у анимаций
// стилей она всегда linear: animation-timing-function уходит в ключи). Новая:
//   • задержка «сложена» (fold): задержки нет, а первые d мс анимация стоит на первом ключе — так она и выглядела в
//     задержку при заливке backwards/both или когда у ключа 0% ничего не задано («то, что под низом»);
//   • конец продлён на ext мс: после прежнего конца анимация стоит на последнем ключе — так она и выглядела после конца
//     при заливке forwards/both или когда у ключа 100% ничего не задано;
//   • общая кривая linear(0, 0 S%, 1 E%, 1) ведёт ход от прежнего начала до прежнего конца ровно так же, как раньше.

// Новое время анимации: { delay, duration, easing } или null — менять нечего.
//   d, D — прежние задержка и длительность (мс); fold — сложить задержку; ext — на сколько продлить конец (мс)
export function alignTiming({ d, D, fold, ext }) {
  const e = ext >= 1 ? ext : 0;
  const f = fold && d > 0;
  if (!e && !f) return null;
  if (!f) {
    const D2 = D + e;
    return { delay: d, duration: D2, easing: `linear(0, 1 ${pc(D / D2)}, 1)`, points: [[0, 0], [D / D2, 1], [1, 1]] };
  }
  const T = d + D + e;
  if (!e) return { delay: 0, duration: T, easing: `linear(0, 0 ${pc(d / T)}, 1)`, points: [[0, 0], [d / T, 0], [1, 1]] };
  return { delay: 0, duration: T, easing: `linear(0, 0 ${pc(d / T)}, 1 ${pc((d + D) / T)}, 1)`, points: [[0, 0], [d / T, 0], [(d + D) / T, 1], [1, 1]] };
}
// семь знаков после запятой в процентах: ход расходится с прежним меньше чем на 1e-7 (на сдвиге в 16 px — две
// миллионные пикселя)
const pc = (x) => `${(x * 100).toFixed(7)}%`;

// Куда переносить концы. fixed — концы, которые не двигаются (мс от сейчас: анимации, которые нельзя трогать, и уже
// перенесённые); movers — концы переносимых (мс от сейчас). Каждый — к уже существующему концу не дальше span мс
// (ближайшему), а нет такого — новый, на самый дальний конец переносимых в пределах span. Конец никогда не переносится
// раньше своего и дальше span, а последний конец не сдвигается вовсе. Возвращает цели в порядке movers.
export function pickEnds(fixed, movers, span) {
  const moments = fixed.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const order = movers.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(movers.length);
  for (let i = 0; i < order.length; i++) {
    const [v, idx] = order[i];
    if (out[idx] !== undefined) continue;
    let m = moments.find((x) => x >= v - 0.5 && x <= v + span);
    if (m === undefined) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] <= v + span) j++;
      m = order[j][0];
      moments.push(m);
      moments.sort((a, b) => a - b);
    }
    for (let k = i; k < order.length && order[k][0] <= m + 0.5; k++) if (out[order[k][1]] === undefined) out[order[k][1]] = Math.max(m, order[k][0]);
  }
  return out;
}

// Можно ли переносить начало и конец анимации: заливка (fill) и что задано у ключей 0% и 100% в её @keyframes
// (kf — { s, e }: у ключа 0% / 100% есть хоть одно свойство). cur — сколько мс анимация уже идёт.
export function canAlign({ delay, fill, cur = 0 }, kf) {
  const back = fill === 'backwards' || fill === 'both', fwd = fill === 'forwards' || fill === 'both';
  return { start: delay > cur && (back || !kf.s), end: fwd || !kf.e };
}

// Ключи @keyframes: { s, e } — у ключа 0% и у ключа 100% задано хоть одно свойство. keys — [[keyText, число свойств], …]
export function keyEnds(keys) {
  const o = { s: false, e: false };
  for (const [text, n] of keys) {
    if (!n) continue;
    if (/(^|,\s*)0%/.test(text)) o.s = true;
    if (/(^|,\s*)100%/.test(text)) o.e = true;
  }
  return o;
}
