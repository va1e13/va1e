// Таблицы по отчётам tools/guild-month.js: несколько прогонов (зёрен) одного варианта сводятся в одну таблицу —
// среднее и разброс «от — до» по прогонам; доли считаются по всем случаям разом, в скобках — разброс по прогонам.
//   node tools/guild-month-report.js a-1.json a-2.json a-3.json          все таблицы разделов А–З (Markdown)
//   node tools/guild-month-report.js --compare имя=a-1.json+a-2.json имя2=b-1.json+b-2.json   главные числа вариантов рядом
//   --only=B,V   только разделы с такими буквами (латиницей: A B V G D E J Z S)
// Числа «что было бы» (прежний счёт битвы, ступени сундука ×0,7 и ×1,3, «слабые не атаковали») — пересчёт тех же
// битв и недель по другому правилу, а не новый прогон: показывает прямой эффект, но не то, как поменялись бы игроки.

import fs from 'node:fs';

const argv = process.argv.slice(2);
const COMPARE = argv.includes('--compare');
const ONLY = (argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const rest = argv.filter((a) => !a.startsWith('--'));
const load = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const DAY = 86400e3, HOUR = 3600e3;
const sum = (a) => a.reduce((s, x) => s + x, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// ячейки: N — число (по прогонам — среднее и разброс), P — доля с числом случаев, Q — доля без него, S — строка
const N = (v, dp = 0) => ({ t: 'n', v, dp });
const P = (num, den) => ({ t: 'p', num, den });
const Q = (num, den) => ({ t: 'q', num, den });
const S = (v) => ({ t: 's', v });

// пробелы между разрядами у ru-RU — неразрывные (коды 160 и 8239): в таблице нужен обычный
const THIN = new RegExp('[' + String.fromCharCode(160) + String.fromCharCode(8239) + ']', 'g');
const ru = (v, dp) => v.toLocaleString('ru-RU', { minimumFractionDigits: dp, maximumFractionDigits: dp }).replace(THIN, ' ');
function fmt(cells) {
  const xs = cells.filter(Boolean);
  if (!xs.length) return '—';
  const t = xs[0].t;
  if (t === 's') return xs[0].v;
  if (t === 'p' || t === 'q') {
    const num = sum(xs.map((x) => x.num)), den = sum(xs.map((x) => x.den));
    if (!den) return '—';
    const each = xs.filter((x) => x.den).map((x) => Math.round((x.num / x.den) * 100));
    const range = each.length > 1 && Math.min(...each) !== Math.max(...each) ? ` (${Math.min(...each)}–${Math.max(...each)})` : '';
    return `${Math.round((num / den) * 100)}%${range}${t === 'p' ? ` из ${ru(den, 0)}` : ''}`;
  }
  const vs = xs.map((x) => x.v).filter((v) => v !== null && v !== undefined && !Number.isNaN(v));
  if (!vs.length) return '—';
  const dp = xs[0].dp, m = mean(vs), lo = Math.min(...vs), hi = Math.max(...vs);
  return vs.length > 1 && ru(lo, dp) !== ru(hi, dp) ? `${ru(m, dp)} (${ru(lo, dp)}–${ru(hi, dp)})` : ru(m, dp);
}

// ---------- расчёт по одному прогону ----------
function build(r) {
  const T = [];
  const table = (sec, title, cols, note) => { const t = { sec, title, note, cols, rows: [] }; T.push(t); return (key, label, cells) => t.rows.push({ key, label, cells }); };
  const cfg = r.meta.cfg, days = r.meta.days, weeks = Math.max(1, Math.floor(days / 7)), W = cfg.war;
  const PL = Object.fromEntries(r.players.map((p) => [p.id, p]));
  const snap = (p, d) => p.daily.find((x) => x.d === d) || null;
  const GS = new Map(r.gsnap.map((g) => [`${g.id}:${g.d}`, g]));
  const gs = (gid, d) => GS.get(`${gid}:${d}`) || null;
  const G = r.guilds.filter((g) => g.id);
  const gname = (gid) => G.find((g) => g.id === gid)?.name || r.gsnap.find((g) => g.id === gid)?.name || 'боты';
  const TYPES = Object.keys(r.types).filter((t) => r.players.some((p) => p.type === t));
  const label = (t) => r.types[t];
  const endOn = (p) => snap(p, days)?.on === 1;
  const members = r.players.filter((p) => p.gkey);
  const units = (have) => have[0] + 3 * have[1] + 9 * have[2];
  const tierOf = (pts, k = 1) => cfg.chest.tiers.reduce((n, t, i) => (pts >= t * k ? i + 1 : n), 0);
  const day0 = r.meta.day0 ?? null;
  const minWk = Math.min(...r.wars.map((w) => Math.floor(w.slot / 10)));
  const warWeek = (w) => (day0 !== null ? Math.floor((w.starts - day0) / (7 * DAY)) + 1 : Math.floor(w.slot / 10) - minWk + 1);

  // --- битвы: стороны, счёт по разным правилам ---
  // NOW — правило счёта, с которым шёл этот прогон: 'cap' — очки на участника состава (в игре с 16.11.2026),
  // 'avg' — сумма, сверх K — среднее за сделанную атаку × K (15–16.11.2026; у отчётов без метки). n — людей в составе
  const NOW = r.meta.score || 'avg';
  const scoreBy = (list, k, n, rule = NOW) => {
    const pts = list.map((a) => a.pts), s = sum(pts);
    if (rule === 'sum') return s;
    if (rule === 'cap') { const all = W.attacks * n; return all > k ? Math.round((s * k) / all) : s; } // несделанная атака — ноль
    if (rule === 'best') return sum([...pts].sort((a, b) => b - a).slice(0, k));
    return pts.length > k ? Math.round((s * k) / pts.length) : s;
  };
  const wars = r.wars.filter((w) => w.status === 'done' && w.d.result).map((w) => {
    const side = (s) => {
      const mem = w.d[s].members, att = w.d.attacks.filter((a) => a.s === s);
      const order = [...mem].sort((a, b) => a.rating - b.rating).map((m) => m.id);
      const third = (id) => { const i = order.indexOf(id); return i < 0 ? null : i < order.length / 3 ? 0 : i >= (order.length * 2) / 3 ? 2 : 1; };
      return { s, gid: s === 'A' ? w.a : w.b, bot: !!mem[0]?.bot, mem, n: mem.length, avg: mean(mem.map((m) => m.rating)), att, users: new Set(att.map((a) => a.by)).size,
        score: s === 'A' ? w.d.result.a : w.d.result.b, third, rating: (id) => mem.find((m) => m.id === id)?.rating || 0 };
    };
    const A = side('A'), B = side('B');
    const res = (s) => (w.d.result.winner === 'draw' ? 0 : w.d.result.winner === s ? 1 : -1);
    return { w, k: w.d.k, A, B, week: warWeek(w), real: !A.bot && !B.bot, res, sides: [A, B], other: (x) => (x === A ? B : A),
      blow: Math.max(A.score, B.score) >= 2 * Math.max(1, Math.min(A.score, B.score)) && A.score !== B.score, close: Math.abs(A.score - B.score) <= 0.1 * Math.max(A.score, B.score, 1) };
  });
  const realSides = wars.flatMap((x) => x.sides.filter((s) => !s.bot).map((s) => ({ x, s, o: x.other(s), res: x.res(s.s) })));
  const perRun = (n) => N(n, 1);
  // «хотел атаковать, а целей не осталось» — из журнала симуляции: сколько таких атак у стороны
  const noTarget = (x, s) => sum(r.attacks.filter((a) => a.none && a.war === x.w.id && s.mem.some((m) => m.id === a.by)).map((a) => a.none));
  for (const e of realSides) e.none = noTarget(e.x, e.s);

  // ===== А. Темп =====
  let row = table('A', 'А1. Гильдии: уровень и опыт', [['lv1', 'ур. нед. 1'], ['lv2', 'нед. 2'], ['lv3', 'нед. 3'], ['lv4', 'нед. 4'], ['xp', 'опыт за месяц'], ['rate', 'опыт в неделю (нед. 2–4)'],
    ['n', 'людей'], ['on', 'из них в игре'], ['to5', 'недель до 5-го ур.'], ['to10', 'до 10-го']],
  'Уровень — на конец недели. «Недель до уровня» — продление темпа недель 2–4 по прямой, а не замер.');
  for (const g of G) {
    const at = (w) => gs(g.id, Math.min(days, w * 7));
    const last = gs(g.id, days), w1 = at(1);
    if (!last) continue;
    const from = w1 || gs(g.id, g.createdOn) || last;
    const rate = weeks > 1 ? (last.xp - from.xp) / Math.max(1, (days - from.d) / 7) : last.xp;
    const until = (lv) => (last.xp >= cfg.levels[lv - 1] ? 0 : rate > 0 ? days / 7 + (cfg.levels[lv - 1] - last.xp) / rate : null);
    row(g.key, g.name, { lv1: N(at(1)?.lv ?? null), lv2: N(at(2)?.lv ?? null), lv3: N(at(3)?.lv ?? null), lv4: N(at(4)?.lv ?? null), xp: N(last.xp), rate: N(rate),
      n: N(last.n), on: N(last.on), to5: N(until(5)), to10: N(until(10)) });
  }
  row = table('A', 'А2. Сундук недели', [['p1', 'очки нед. 1'], ['p2', 'нед. 2'], ['p3', 'нед. 3'], ['p4', 'нед. 4'], ['t', 'ступень (средняя)'], ['q', `набрали ${cfg.chest.minPoints} очков`], ['it', 'недель с вещью в сундуке']],
    'Очки недели — на вечер воскресенья. Ступени: ' + cfg.chest.tiers.join(' / ') + ' очков; вещь — со ступени ' + cfg.chest.itemFrom + '.');
  for (const g of G) {
    const ws = []; for (let w = 1; w <= weeks; w++) { const s = gs(g.id, w * 7); if (s) ws.push(s); }
    if (!ws.length) continue;
    const pw = (w) => N(gs(g.id, w * 7)?.wpts ?? null);
    row(g.key, g.name, { p1: pw(1), p2: pw(2), p3: pw(3), p4: pw(4), t: N(mean(ws.map((s) => tierOf(s.wpts))), 1), q: P(sum(ws.map((s) => s.q)), sum(ws.map((s) => s.n))),
      it: P(ws.filter((s) => tierOf(s.wpts) >= cfg.chest.itemFrom).length, ws.length) });
  }
  const typeRows = (fn, who = members) => { for (const t of TYPES) { const ps = who.filter((p) => p.type === t); if (ps.length) fn(t, ps); } };
  row = table('A', 'А3. Вещи у игроков гильдий (кто играет до конца месяца)', [['n', 'игроков'], ['i1', 'вещей к концу нед. 1'], ['i2', 'нед. 2'], ['i3', 'нед. 3'], ['i4', 'нед. 4'],
    ['q4', 'из них +4%'], ['q7', '+7%'], ['q10', '+10%'], ['sewn', 'сшито раз'], ['lift', 'прибавка к рейтингу, %']],
  'Вещей — штук на игрока. «Прибавка к рейтингу» — на сколько надетые вещи подняли рейтинг подбора команды.');
  typeRows((t, ps) => {
    const act = ps.filter(endOn);
    if (!act.length) return;
    const it = (w) => N(mean(act.map((p) => sum(snap(p, Math.min(days, w * 7))?.have || [0]))), 1);
    const end = act.map((p) => snap(p, days));
    row(t, label(t), { n: N(act.length), i1: it(1), i2: it(2), i3: it(3), i4: it(4), q4: N(mean(end.map((s) => s.have[0])), 1), q7: N(mean(end.map((s) => s.have[1])), 1),
      q10: N(mean(end.map((s) => s.have[2])), 2), sewn: N(mean(act.map((p) => p.flow.sewn)), 1), lift: N(mean(end.map((s) => s.lift)), 1) });
  });
  row = table('A', 'А4. Первая вещь', [['got', 'получили вещь'], ['d', 'день первой вещи (медиана)'], ['lo', 'самый ранний'], ['hi', 'самый поздний'], ['g7', 'есть +7% к концу'], ['d7', 'день первой +7%'], ['g10', 'есть +10%']],
    'Все игроки гильдий, включая бросивших игру. День 1 — понедельник, когда гильдии созданы; первая битва кончается на 4-й день.');
  typeRows((t, ps) => {
    const f = ps.map((p) => p.flow.firstItem).filter((d) => d !== null), f7 = ps.map((p) => p.flow.first7).filter((d) => d !== null);
    row(t, label(t), { got: P(f.length, ps.length), d: N(median(f)), lo: N(f.length ? Math.min(...f) : null), hi: N(f.length ? Math.max(...f) : null), g7: P(f7.length, ps.length), d7: N(median(f7)),
      g10: P(ps.filter((p) => p.flow.first10 !== null).length, ps.length) });
  });
  row = table('A', 'А5. Гнёзда под вещи в команде к концу месяца', [['epic', 'Epic: занято'], ['legendary', 'Legendary'], ['mythic', 'Mythic'], ['slots', 'гнёзд в команде'], ['free', 'вещей лежит без дела']],
    'Доля занятых гнёзд у карт основной команды. «Без дела» — свободные вещи на игрока (некуда надеть или хуже надетых).');
  typeRows((t, ps) => {
    const end = ps.filter(endOn).map((p) => snap(p, days));
    if (!end.length) return;
    const cell = (rar) => Q(sum(end.map((s) => s.slots[rar]?.[0] || 0)), sum(end.map((s) => s.slots[rar]?.[1] || 0)));
    const all = end.map((s) => sum(Object.values(s.slots).map((x) => x[1]))), worn = end.map((s) => sum(Object.values(s.slots).map((x) => x[0])));
    row(t, label(t), { epic: cell('epic'), legendary: cell('legendary'), mythic: cell('mythic'), slots: N(mean(all), 1), free: N(mean(end.map((s, i) => sum(s.have) - worn[i])), 1) });
  });

  // ===== Б. Баланс гильдий =====
  row = table('B', 'Б1. Битвы по гильдиям', [['wars', 'битв'], ['win', 'побед'], ['draw', 'ничьих'], ['bots', 'с ботами'], ['bwin', 'побед над ботами'], ['opp', 'разных соперников'],
    ['n', 'людей в составе'], ['users', 'атаковали'], ['used', 'атак использовано'], ['none', 'атак сорвалось: нет целей'], ['r1', 'рейтинг: первая битва'], ['r2', 'последняя']],
  'Состав и рейтинг — снимок на начало битвы (средний рейтинг подбора участников). «Атаковали» — доля участников состава, сделавших хотя бы одну атаку. «Нет целей» — игрок пришёл атаковать, а по каждому сопернику уже сделано по три атаки (доля от атак состава).');
  for (const g of G) {
    const mine = realSides.filter((e) => e.s.gid === g.id);
    if (!mine.length) { row(g.key, g.name, { wars: N(0) }); continue; }
    const vb = mine.filter((e) => e.o.bot);
    row(g.key, g.name, { wars: N(mine.length), win: P(mine.filter((e) => e.res > 0).length, mine.length), draw: N(mine.filter((e) => e.res === 0).length), bots: N(vb.length),
      bwin: P(vb.filter((e) => e.res > 0).length, vb.length), opp: N(new Set(mine.filter((e) => !e.o.bot).map((e) => e.o.gid)).size), n: N(mean(mine.map((e) => e.s.n)), 1),
      users: Q(sum(mine.map((e) => e.s.users)), sum(mine.map((e) => e.s.n))), used: Q(sum(mine.map((e) => e.s.att.length)), sum(mine.map((e) => e.s.n * W.attacks))),
      none: Q(sum(mine.map((e) => e.none)), sum(mine.map((e) => e.s.n * W.attacks))), r1: N(mine[0].s.avg), r2: N(mine[mine.length - 1].s.avg) });
  }
  const rr = wars.filter((x) => x.real), rb = wars.filter((x) => !x.real);
  const decided = rr.filter((x) => x.res('A') !== 0);
  row = table('B', 'Б2. Что решает исход (гильдия против гильдии, без ничьих)', [['n', 'битв'], ['win', 'побеждает']], 'Доля побед той стороны, что названа в строке.');
  const gapRow = (key, lab, lo, hi) => {
    const xs = decided.filter((x) => { const g = Math.max(x.A.avg, x.B.avg) / Math.max(1, Math.min(x.A.avg, x.B.avg)); return g >= lo && g < hi; });
    row(key, lab, { n: perRun(xs.length), win: P(xs.filter((x) => x.res(x.A.avg >= x.B.avg ? 'A' : 'B') > 0).length, xs.length) });
  };
  gapRow('g0', 'сильнее по рейтингу меньше чем на 5%', 1, 1.05);
  gapRow('g1', 'сильнее на 5–10%', 1.05, 1.1);
  gapRow('g2', 'сильнее на 10% и больше', 1.1, 99);
  const sized = decided.filter((x) => Math.abs(x.A.n - x.B.n) >= 2);
  row('size', 'та, где людей больше (разница от двух)', { n: perRun(sized.length), win: P(sized.filter((x) => x.res(x.A.n > x.B.n ? 'A' : 'B') > 0).length, sized.length) });
  // размер и сила вместе: побеждает ли большая, когда она же и слабее по рейтингу
  const bigOf = (x) => (x.A.n > x.B.n ? x.A : x.B);
  const bs = sized.filter((x) => bigOf(x).avg >= x.other(bigOf(x)).avg), bw = sized.filter((x) => bigOf(x).avg < x.other(bigOf(x)).avg);
  row('bigStrong', '— большая, и она же сильнее по рейтингу', { n: perRun(bs.length), win: P(bs.filter((x) => x.res(bigOf(x).s) > 0).length, bs.length) });
  row('bigWeak', '— большая, но слабее по рейтингу', { n: perRun(bw.length), win: P(bw.filter((x) => x.res(bigOf(x).s) > 0).length, bw.length) });
  const share = (s) => s.att.length / (s.n * W.attacks);
  const parted = decided.filter((x) => Math.abs(share(x.A) - share(x.B)) >= 0.1);
  row('part', 'та, где использовано больше атак (разница от 10 п. п.)', { n: perRun(parted.length), win: P(parted.filter((x) => x.res(share(x.A) > share(x.B) ? 'A' : 'B') > 0).length, parted.length) });
  const absAtt = decided.filter((x) => x.A.att.length !== x.B.att.length);
  row('abs', 'та, что сделала больше атак числом', { n: perRun(absAtt.length), win: P(absAtt.filter((x) => x.res(x.A.att.length > x.B.att.length ? 'A' : 'B') > 0).length, absAtt.length) });
  row = table('B', 'Б5. Размер гильдий в паре (гильдия против гильдии)', [['n', 'битв за месяц'], ['big', 'побеждает большая'], ['pb', 'очков за атаку у большой'], ['ps', 'у меньшей'], ['ub', 'атаковали в большой'], ['us', 'в меньшей'], ['none', 'атак большой сорвалось: нет целей']],
    'Очки за атаку показывают, кому достаются цели слабее. С общим пределом «три атаки по сопернику» (до 16.11.2026) у меньшей гильдии целей на выбор было больше, чем атак, у большой — меньше; с пределом по размерам выбор у сторон одинаковый.');
  for (const [key, lab, lo, hi] of [['x15', 'людей больше в полтора раза и сильнее', 1.5, 99], ['x1', 'людей больше, но меньше чем в полтора раза', 1.0001, 1.5], ['eq', 'людей поровну', 0, 1.0001]]) {
    const xs = rr.filter((x) => { const k = Math.max(x.A.n, x.B.n) / Math.min(x.A.n, x.B.n); return k >= lo && k < hi; });
    const big = (x) => (x.A.n >= x.B.n ? x.A : x.B), small = (x) => x.other(big(x));
    const dec = xs.filter((x) => x.res('A') !== 0);
    const pts = (ss) => { const a = ss.flatMap((s) => s.att); return N(a.length ? sum(a.map((y) => y.pts)) / a.length : null, 2); };
    row(key, lab, { n: perRun(xs.length), ...(key === 'eq' ? {} : { big: P(dec.filter((x) => x.res(big(x).s) > 0).length, dec.length) }), pb: pts(xs.map(big)), ps: pts(xs.map(small)),
      ub: Q(sum(xs.map((x) => big(x).users)), sum(xs.map((x) => big(x).n))), us: Q(sum(xs.map((x) => small(x).users)), sum(xs.map((x) => small(x).n))),
      none: Q(sum(xs.map((x) => noTarget(x, big(x)))), sum(xs.map((x) => big(x).n * W.attacks))) });
  }
  row = table('B', 'Б3. Как кончаются битвы', [['n', 'битв за месяц'], ['blow', 'разгром (счёт вдвое больше)'], ['close', 'близкие (разница до 10%)'], ['draw', 'ничьи'], ['gwin', 'побед гильдии']],
    '«Побед гильдии» — только про битвы с ботами: в битве двух гильдий одна из них побеждает всегда (кроме ничьих).');
  row('real', 'гильдия против гильдии', { n: perRun(rr.length), blow: P(rr.filter((x) => x.blow).length, rr.length), close: P(rr.filter((x) => x.close).length, rr.length), draw: P(rr.filter((x) => x.res('A') === 0).length, rr.length) });
  row('bots', 'гильдия против ботов', { n: perRun(rb.length), blow: P(rb.filter((x) => x.blow).length, rb.length), close: P(rb.filter((x) => x.close).length, rb.length), draw: P(rb.filter((x) => x.res('A') === 0).length, rb.length),
    gwin: P(rb.filter((x) => x.res(x.A.bot ? 'B' : 'A') > 0).length, rb.length) });
  row = table('B', 'Б4. Снежный ком: растут ли победители быстрее', [['win', 'побед в битвах'], ['r1', 'рейтинг, конец нед. 1'], ['r4', 'конец нед. 4'], ['grow', 'рост, %'], ['lift', 'из них дали вещи, %'], ['units', 'вещей на участника (в единицах +4%)']],
    'Рейтинг — средний рейтинг подбора участников, которые играют до конца. Вещь +7% считается за три +4%, +10% — за девять.');
  const snow = [];
  for (const g of G) {
    const last = gs(g.id, days);
    if (!last) continue;
    const ps = last.mx.map((m) => PL[m.id]).filter((p) => p && endOn(p) && p.type !== 'alt');
    const mine = realSides.filter((e) => e.s.gid === g.id);
    if (!ps.length || !mine.length) continue;
    const r1 = mean(ps.map((p) => snap(p, Math.min(7, days))?.mpow || 0)), r4 = mean(ps.map((p) => snap(p, days).mpow));
    const e = { key: g.key, name: g.name, wins: mine.filter((x) => x.res > 0).length, n: mine.length, r1, r4, grow: (r4 / Math.max(1, r1) - 1) * 100,
      lift: mean(ps.map((p) => snap(p, days).lift)), units: mean(ps.map((p) => units(snap(p, days).have))) };
    snow.push(e);
    row(g.key, g.name, { win: P(e.wins, e.n), r1: N(r1), r4: N(r4), grow: N(e.grow, 1), lift: N(e.lift, 1), units: N(e.units, 1) });
  }
  for (const [key, lab, f] of [['hi', 'гильдии, где побед половина и больше', (e) => e.wins / e.n >= 0.5], ['lo', 'гильдии, где побед меньше половины', (e) => e.wins / e.n < 0.5]]) {
    const xs = snow.filter(f);
    if (xs.length) row(key, `**${lab}**`, { win: P(sum(xs.map((e) => e.wins)), sum(xs.map((e) => e.n))), r1: N(mean(xs.map((e) => e.r1))), r4: N(mean(xs.map((e) => e.r4))), grow: N(mean(xs.map((e) => e.grow)), 1),
      lift: N(mean(xs.map((e) => e.lift)), 1), units: N(mean(xs.map((e) => e.units)), 1) });
  }

  // ===== В. Цена слабой атаки =====
  // у кого счёт — не просто сумма: при счёте «среднее × K» — у стороны, сделавшей больше K атак; при счёте «очки на
  // участника» — у стороны, где людей больше (у неё сумма умножается на отношение размеров)
  const over = NOW === 'cap' ? realSides.filter((e) => e.s.n > e.o.n && e.s.att.length) : realSides.filter((e) => e.s.att.length > e.x.k);
  const marg = [];
  for (const e of over) {
    const all = scoreBy(e.s.att, e.x.k, e.s.n);
    for (const a of e.s.att) marg.push({ m: all - scoreBy(e.s.att.filter((x) => x !== a), e.x.k, e.s.n), pts: a.pts, third: e.s.third(a.by), type: PL[a.by]?.type, avg: sum(e.s.att.map((x) => x.pts)) / e.s.att.length });
  }
  row = table('V', 'В1. Атаки большей гильдии: как каждая меняет счёт', [['n', 'атак за месяц'], ['down', 'опустили счёт'], ['zero', 'не изменили'], ['up', 'подняли'], ['m', 'в среднем очков счёта за атаку'], ['pts', 'очков за саму атаку']],
    'Для каждой атаки: счёт гильдии с ней минус счёт без неё. В прогонах со счётом «среднее × K» (15–16.11.2026) — гильдии, где атак больше K; со счётом «очки на участника» — гильдии, где людей больше, чем у соперника.');
  const margRow = (key, lab, xs) => row(key, lab, { n: perRun(xs.length), down: Q(xs.filter((x) => x.m < 0).length, xs.length), zero: Q(xs.filter((x) => x.m === 0).length, xs.length), up: Q(xs.filter((x) => x.m > 0).length, xs.length),
    m: N(mean(xs.map((x) => x.m)), 2), pts: N(mean(xs.map((x) => x.pts)), 2) });
  margRow('all', 'все такие атаки', marg);
  margRow('weak', 'слабейшая треть состава', marg.filter((x) => x.third === 0));
  margRow('mid', 'средняя треть', marg.filter((x) => x.third === 1));
  margRow('top', 'сильнейшая треть', marg.filter((x) => x.third === 2));
  margRow('casual', 'залётные игроки', marg.filter((x) => x.type === 'casual'));
  row = table('V', 'В2. Если бы «лишние» слабейшие не атаковали', [['n', 'битв у большей гильдии'], ['same', 'исход тот же'], ['better', 'стало бы лучше'], ['worse', 'стало бы хуже'], ['d', 'счёт изменился бы на']],
    'Пересчёт тех же битв: слабейшие по рейтингу участники (столько, на сколько людей гильдия больше соперника) не атакуют, пока атак остаётся не меньше K. «Лучше» — поражение стало ничьей или победой, ничья — победой. Пересчёт не учитывает, что освободившиеся цели достались бы сильным, — это видно только в прогоне «слабые не бьют».');
  const cf = over.map((e) => {
    // слабейшие по одному перестают атаковать, пока атак остаётся не меньше K (иначе счёт упал бы просто от нехватки атак)
    let keep = e.s.att;
    for (const m of [...e.s.mem].sort((a, b) => a.rating - b.rating).slice(0, Math.max(0, e.s.n - e.o.n))) {
      const next = keep.filter((a) => a.by !== m.id);
      if (next.length >= e.x.k) keep = next;
    }
    const mine = scoreBy(keep, e.x.k, e.s.n), now = Math.sign(e.s.score - e.o.score), then = Math.sign(mine - e.o.score);
    return { d: mine - e.s.score, now, then };
  });
  row('all', 'все гильдии', { n: perRun(cf.length), same: P(cf.filter((c) => c.now === c.then).length, cf.length), better: P(cf.filter((c) => c.then > c.now).length, cf.length), worse: P(cf.filter((c) => c.then < c.now).length, cf.length),
    d: N(mean(cf.map((c) => c.d)), 1) });

  // ===== Г. Устройство боёв =====
  const atts = wars.flatMap((x) => x.sides.flatMap((s) => s.att.map((a) => ({ ...a, x, s, o: x.other(s), bot: s.bot }))));
  const mineA = atts.filter((a) => !a.bot), botA = atts.filter((a) => a.bot);
  row = table('G', 'Г1. Очки за атаку', [...Array.from({ length: 9 }, (_, i) => [`p${i}`, String(i)]), ['avg', 'в среднем'], ['win', 'побед'], ['kos', 'выбито тянок']],
    'Очки: 1 за выбитую тянку и 3 за победу, всего до 8. Доля атак с таким числом очков.');
  const ptsRow = (key, lab, xs) => row(key, lab, { ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`p${i}`, Q(xs.filter((a) => a.pts === i).length, xs.length)])), avg: N(mean(xs.map((a) => a.pts)), 2),
    win: P(xs.filter((a) => a.win).length, xs.length), kos: N(mean(xs.map((a) => a.kos)), 2) });
  ptsRow('me', 'атаки игроков', mineA);
  ptsRow('bot', 'атаки ботов', botA);
  for (const t of TYPES) { const xs = mineA.filter((a) => PL[a.by]?.type === t); if (xs.length) ptsRow(t, `— ${label(t)}`, xs); }
  row = table('G', 'Г2. Атака против рейтинга цели', [['n', 'атак за месяц'], ['win', 'побед'], ['pts', 'очков'], ['kos', 'выбито']],
    'Отношение рейтинга подбора атакующего к рейтингу цели на начало битвы (только цели-игроки).');
  for (const [key, lab, lo, hi] of [['r0', 'цель сильнее на 10% и больше', 0, 0.9], ['r1', 'цель сильнее до 10%', 0.9, 1], ['r2', 'цель слабее до 10%', 1, 1.1], ['r3', 'цель слабее на 10–25%', 1.1, 1.25], ['r4', 'цель слабее на 25% и больше', 1.25, 99]]) {
    const xs = mineA.filter((a) => !a.o.bot && a.o.rating(a.to) > 0).filter((a) => { const k = a.s.rating(a.by) / a.o.rating(a.to); return k >= lo && k < hi; });
    row(key, lab, { n: perRun(xs.length), win: P(xs.filter((a) => a.win).length, xs.length), pts: N(mean(xs.map((a) => a.pts)), 2), kos: N(mean(xs.map((a) => a.kos)), 2) });
  }
  row = table('G', 'Г3. Атаки: длина, брошенные, неиспользованные', [['turns', 'ходов в бою'], ['drop', 'бой брошен'], ['forced', 'доиграл ИИ при итоге'], ['unused', 'атак не использовано'], ['none', 'из них: не осталось целей'], ['zero', 'участников без единой атаки']],
    'Брошенный бой доигрывает ИИ без навыков. «Не использовано» — от всех атак, что были у составов гильдий; «не осталось целей» — игрок пришёл атаковать, а по каждому сопернику уже сделано по три атаки.');
  const logA = r.attacks.filter((a) => a.turns !== undefined), dropA = r.attacks.filter((a) => a.drop);
  row('all', 'все гильдии', { turns: N(mean(logA.map((a) => a.turns)), 1), drop: P(dropA.length, logA.length + dropA.length), forced: P(mineA.filter((a) => a.forced).length, mineA.length),
    unused: P(sum(realSides.map((e) => e.s.n * W.attacks - e.s.att.length)), sum(realSides.map((e) => e.s.n * W.attacks))),
    none: P(sum(realSides.map((e) => e.none)), sum(realSides.map((e) => e.s.n * W.attacks))), zero: P(sum(realSides.map((e) => e.s.n - e.s.users)), sum(realSides.map((e) => e.s.n))) });
  row = table('G', 'Г4. Кого бьют (гильдия против гильдии)', [['hits', 'атак по участнику'], ['max', `получили ${W.perTarget} атаки и больше`], ['none', 'не тронули'], ['lost', 'проиграли защиту']],
    'Кого бьют: участники состава по рейтингу, третями. «Проиграли защиту» — доля атак по ним, закончившихся победой атакующего.');
  const defs = wars.filter((x) => x.real).flatMap((x) => x.sides.flatMap((s) => s.mem.map((m) => { const hits = x.other(s).att.filter((a) => a.to === m.id); return { third: s.third(m.id), hits: hits.length, lost: hits.filter((a) => a.win).length }; })));
  for (const [i, lab] of [[0, 'слабейшая треть состава'], [1, 'средняя треть'], [2, 'сильнейшая треть']]) {
    const xs = defs.filter((d) => d.third === i);
    row(`t${i}`, lab, { hits: N(mean(xs.map((d) => d.hits)), 2), max: P(xs.filter((d) => d.hits >= W.perTarget).length, xs.length), none: P(xs.filter((d) => !d.hits).length, xs.length), lost: Q(sum(xs.map((d) => d.lost)), sum(xs.map((d) => d.hits))) });
  }
  row = table('G', 'Г5. Дружеские бои', [['n', 'боёв за месяц'], ['poster', 'побеждает вызвавший'], ['first', 'побеждает тот, кто ходит первым'], ['turns', 'ходов'], ['jury', 'дошло до жюри']],
    'Все карты 50-го уровня с пятью звёздами, без вещей. За обе стороны ходит ИИ с навыками.');
  const okD = r.duels.filter((d) => !d.fail);
  const duelRow = (key, lab, xs) => row(key, lab, { n: perRun(xs.length), poster: P(sum(xs.map((d) => d.posterWon)), xs.length), first: P(sum(xs.map((d) => d.firstWon)), xs.length), turns: N(mean(xs.map((d) => d.turns)), 1),
    jury: Q(xs.filter((d) => d.reason === 'jury').length, xs.length) });
  // режимы, которые есть в этих прогонах («классика» и «правило» — только в отчётах до 16.11.2026)
  for (const [m, lab] of [['mirror', 'зеркало'], ['draft', 'выбор карт'], ['duo', '2 на 2'], ['classic', 'классика'], ['rule', 'правило']]) if (okD.some((d) => d.mode === m)) duelRow(m, lab, okD.filter((d) => d.mode === m));
  for (const rule of [...new Set(okD.filter((d) => d.rule).map((d) => d.rule))].sort()) duelRow(`rule:${rule}`, `— правило ${rule}`, okD.filter((d) => d.rule === rule));
  row('fail', 'не состоялось', { n: perRun(r.duels.filter((d) => d.fail).length) });

  // ===== Д. Сложность =====
  const wk = (d) => Math.min(weeks, Math.ceil(d / 7));
  row = table('D', 'Д1. Арена: доля побед по неделям', [['w1', 'нед. 1'], ['w2', 'нед. 2'], ['w3', 'нед. 3'], ['w4', 'нед. 4'], ['bot', 'боёв с ботами'], ['n', 'боёв за месяц на игрока']], 'Все игроки, в гильдии и без.');
  for (const t of TYPES) {
    const xs = r.arena.filter((a) => a.t === t);
    if (!xs.length) continue;
    const w = (i) => { const ys = xs.filter((a) => wk(a.d) === i); return Q(sum(ys.map((a) => a.w)), ys.length); };
    row(t, label(t), { w1: w(1), w2: w(2), w3: w(3), w4: w(4), bot: Q(sum(xs.map((a) => a.bot)), xs.length), n: N(xs.length / Math.max(1, r.players.filter((p) => p.type === t).length)) });
  }
  row = table('D', 'Д2. Арена: игрок с вещами против игрока без вещей при равном рейтинге', [['n', 'боёв за месяц'], ['win', 'побед у атакующего']],
    'Соперник — живой игрок, рейтинги подбора отличаются не больше чем на 5%. Вещи входят в рейтинг — при верных весах доля побед не должна зависеть от вещей.');
  const eq = r.arena.filter((a) => !a.bot && a.oi >= 0 && a.k >= 0.95 && a.k <= 1.05);
  for (const [key, lab, f] of [['wn', 'с вещами против без вещей', (a) => a.mi > 0 && a.oi === 0], ['nw', 'без вещей против с вещами', (a) => a.mi === 0 && a.oi > 0], ['ww', 'оба с вещами', (a) => a.mi > 0 && a.oi > 0], ['nn', 'оба без вещей', (a) => a.mi === 0 && a.oi === 0],
    ['more', 'вещей на 4 и больше, чем у соперника', (a) => a.mi - a.oi >= 4], ['less', 'вещей на 4 и меньше, чем у соперника', (a) => a.oi - a.mi >= 4]]) {
    const xs = eq.filter(f);
    row(key, lab, { n: perRun(xs.length), win: P(sum(xs.map((a) => a.w)), xs.length) });
  }
  row = table('D', 'Д3. Испытания по типам игроков', [['n1', 'боёв, нед. 1'], ['w1', 'побед, нед. 1'], ['s1', 'ступень, нед. 1'], ['n4', 'боёв, нед. 4'], ['w4', 'побед, нед. 4'], ['s4', 'ступень, нед. 4']],
    'Игрок бьёт старшую открытую ступень, чей ориентир силы не выше его силы +5%; после поражения — ступенью ниже.');
  for (const t of TYPES) {
    const xs = r.trials.filter((a) => a.t === t);
    if (!xs.length) continue;
    const a = xs.filter((x) => wk(x.d) === 1), b = xs.filter((x) => wk(x.d) === weeks);
    row(t, label(t), { n1: perRun(a.length), w1: Q(sum(a.map((x) => x.w)), a.length), s1: N(mean(a.map((x) => x.step)), 1), n4: perRun(b.length), w4: Q(sum(b.map((x) => x.w)), b.length), s4: N(mean(b.map((x) => x.step)), 1) });
  }
  row = table('D', 'Д4. Испытания: сила к ориентиру ступени и вещи', [['n0', 'боёв без вещей'], ['w0', 'побед без вещей'], ['n1', 'боёв с вещами'], ['w1', 'побед с вещами']],
    'Сила команды (с вещами) к ориентиру силы ступени. Сила босса от вещей игрока не зависит.');
  for (const [key, lab, lo, hi] of [['a0', 'сила ниже ориентира на 5% и больше', 0, 0.95], ['a', 'ниже до 5%', 0.95, 1], ['b', 'выше до 10%', 1, 1.1], ['c', 'выше на 10–30%', 1.1, 1.3], ['d', 'выше на 30% и больше', 1.3, 99]]) {
    const xs = r.trials.filter((a) => a.r >= lo && a.r < hi), a = xs.filter((x) => !x.it), b = xs.filter((x) => x.it);
    row(key, lab, { n0: perRun(a.length), w0: Q(sum(a.map((x) => x.w)), a.length), n1: perRun(b.length), w1: Q(sum(b.map((x) => x.w)), b.length) });
  }
  row = table('D', 'Д5. Испытания по ступеням', [['n', 'боёв за месяц'], ['w1', 'побед, нед. 1'], ['w4', 'побед, нед. 4'], ['w', 'побед за месяц']]);
  for (let st = 1; st <= 5; st++) {
    const xs = r.trials.filter((a) => a.step === st);
    if (!xs.length) continue;
    const a = xs.filter((x) => wk(x.d) === 1), b = xs.filter((x) => wk(x.d) === weeks);
    row(`s${st}`, `ступень ${st}`, { n: perRun(xs.length), w1: Q(sum(a.map((x) => x.w)), a.length), w4: Q(sum(b.map((x) => x.w)), b.length), w: P(sum(xs.map((x) => x.w)), xs.length) });
  }

  // ===== Е. Экономика =====
  row = table('E', 'Е1. Жетоны за месяц на игрока', [['win', 'за победы и ничьи'], ['loss', 'за поражения'], ['chest', 'из сундука'], ['in', 'всего пришло'], ['shop', 'потрачено в лавке'], ['left', 'осталось'], ['share', 'потрачено от пришедшего']],
    'Игроки гильдий, которые играют до конца месяца.');
  const tokRow = (key, lab, ps) => {
    if (!ps.length) return;
    const f = (k) => mean(ps.map((p) => p.flow[k]));
    row(key, lab, { win: N(f('tokWin')), loss: N(f('tokLoss')), chest: N(f('tokChest')), in: N(f('tokWar') + f('tokChest')), shop: N(f('tokShop')), left: N(mean(ps.map((p) => snap(p, days).tok))),
      share: Q(sum(ps.map((p) => p.flow.tokShop)), sum(ps.map((p) => p.flow.tokWar + p.flow.tokChest))) });
  };
  typeRows((t, ps) => tokRow(t, label(t), ps.filter(endOn)));
  for (const g of G) tokRow(`g:${g.key}`, `«${g.name}»`, members.filter((p) => p.gkey === g.key && endOn(p) && p.type !== 'alt'));
  row = table('E', 'Е2. Откуда вещи за месяц (штук на игрока)', [['win', 'победа в битве'], ['loss', 'поражение'], ['chest', 'сундук'], ['shop', 'лавка'], ['all', 'всего'], ['units', 'в единицах +4% к концу'], ['perw', 'единиц в неделю (нед. 2–4)']],
    'Игроки гильдий, которые играют до конца. «Единицы» учитывают качество: +7% — три, +10% — девять.');
  const itRow = (key, lab, ps) => {
    if (!ps.length) return;
    const f = (k) => mean(ps.map((p) => p.flow[k]));
    const rate = weeks > 1 ? mean(ps.map((p) => (units(snap(p, days).have) - units(snap(p, 7)?.have || [0, 0, 0])) / ((days - 7) / 7))) : null;
    row(key, lab, { win: N(f('itWin'), 1), loss: N(f('itLoss'), 1), chest: N(f('itChest'), 1), shop: N(f('itShop'), 1), all: N(f('itWar') + f('itChest') + f('itShop'), 1),
      units: N(mean(ps.map((p) => units(snap(p, days).have))), 1), perw: N(rate, 1) });
  };
  typeRows((t, ps) => itRow(t, label(t), ps.filter(endOn)));
  for (const g of G) itRow(`g:${g.key}`, `«${g.name}»`, members.filter((p) => p.gkey === g.key && endOn(p) && p.type !== 'alt'));

  // ===== Ж. Интерес (по признакам) =====
  row = table('J', 'Ж1. Ход битвы', [['n', 'битв за месяц'], ['close', 'близкие'], ['flips', 'смен лидера за битву'], ['dec', 'исход решён за столько часов до конца (медиана)'], ['early', 'решено в первые сутки'], ['a24', 'атак в первые сутки']],
    'Счёт пересчитан после каждой атаки по правилу битвы. «Решён» — после этого момента лидер не менялся.');
  const drama = (x) => {
    const list = [...x.w.d.attacks].sort((a, b) => a.at - b.at);
    let lead = 0, flips = 0, since = x.w.starts;
    const got = [];
    for (const a of list) {
      got.push(a);
      const sa = scoreBy(got.filter((y) => y.s === 'A'), x.k, x.A.n), sb = scoreBy(got.filter((y) => y.s === 'B'), x.k, x.B.n), now = Math.sign(sa - sb);
      if (now !== 0 && now !== lead) { if (lead !== 0) flips++; lead = now; since = a.at; }
      else if (now === 0 && lead !== 0) { lead = 0; since = a.at; }
    }
    return { flips, before: (x.w.ends - since) / HOUR, early: since - x.w.starts <= 24 * HOUR, a24: list.filter((a) => a.at - x.w.starts <= 24 * HOUR).length / Math.max(1, list.length) };
  };
  for (const [key, lab, xs] of [['real', 'гильдия против гильдии', rr], ['bots', 'гильдия против ботов', rb]]) {
    const ds = xs.map(drama);
    row(key, lab, { n: perRun(xs.length), close: P(xs.filter((x) => x.close).length, xs.length), flips: N(mean(ds.map((d) => d.flips)), 1), dec: N(median(ds.map((d) => d.before))), early: Q(ds.filter((d) => d.early).length, ds.length),
      a24: N(mean(ds.map((d) => d.a24)) === null ? null : mean(ds.map((d) => d.a24)) * 100) });
  }
  row = table('J', 'Ж2. Как часто игроку есть что делать и что получать в гильдии', [['acts', 'дней с делом в гильдии'], ['news', 'дней с новой вещью или наградой'], ['gap', 'дней между новым'], ['wars', 'битв с его атакой'], ['skip', 'битв пропущено']],
    'Игроки гильдий, которые играют до конца. «Дело» — атака, награда, сундук, покупка, вещь, дружеский бой, обмен. Чат не считается — боты не переписываются.');
  const inWars = (p) => realSides.filter((e) => e.s.mem.some((m) => m.id === p.id));
  typeRows((t, ps) => {
    const act = ps.filter(endOn);
    if (!act.length) return;
    const nd = (p) => new Set(p.flow.news).size;
    row(t, label(t), { acts: Q(sum(act.map((p) => p.flow.acts.length)), act.length * days), news: N(mean(act.map(nd)), 1), gap: N(mean(act.map((p) => (nd(p) ? days / nd(p) : days))), 1),
      wars: N(mean(act.map((p) => inWars(p).filter((e) => e.s.att.some((a) => a.by === p.id)).length)), 1), skip: Q(sum(act.map((p) => inWars(p).filter((e) => !e.s.att.some((a) => a.by === p.id)).length)), sum(act.map((p) => inWars(p).length))) });
  });
  row = table('J', 'Ж3. Вклад слабейшей трети гильдии', [['xp', 'доля в опыте гильдии'], ['pts', 'доля в очках битв'], ['att', 'доля в атаках'], ['fair', 'их доля в составе']],
    'Слабейшая треть — по рейтингу подбора на конец месяца (опыт) и на начало каждой битвы (очки и атаки).');
  for (const g of G) {
    const last = gs(g.id, days);
    if (!last || last.mx.length < 3) continue;
    const order = [...last.mx].sort((a, b) => (snap(PL[a.id], days)?.mpow || 0) - (snap(PL[b.id], days)?.mpow || 0)), weak = order.slice(0, Math.ceil(order.length / 3));
    const mine = realSides.filter((e) => e.s.gid === g.id), wa = mine.flatMap((e) => e.s.att.filter((a) => e.s.third(a.by) === 0)), aa = mine.flatMap((e) => e.s.att);
    row(g.key, g.name, { xp: Q(sum(weak.map((m) => m.xp)), sum(last.mx.map((m) => m.xp))), pts: Q(sum(wa.map((a) => a.pts)), sum(aa.map((a) => a.pts))), att: Q(wa.length, aa.length), fair: Q(weak.length, order.length) });
  }
  row = table('J', 'Ж4. Обидные исходы и залётный игрок', [['v', 'доля']], '');
  const lost = realSides.filter((e) => e.res < 0), won = realSides.filter((e) => e.res > 0);
  row('full', 'проиграли, хотя использовали 90% атак и больше (от поражений)', { v: P(lost.filter((e) => share(e.s) >= 0.9).length, lost.length) });
  row('noshow', 'победили соперника-гильдию, который использовал меньше половины атак (от побед над гильдиями)', { v: P(won.filter((e) => !e.o.bot && share(e.o) < 0.5).length, won.filter((e) => !e.o.bot).length) });
  row('dead', 'в составе на начало битвы — участники, бросившие игру', { v: P(sum(realSides.map((e) => e.s.mem.filter((m) => PL[m.id] && (snap(PL[m.id], Math.min(days, Math.max(1, Math.floor((e.x.w.starts - (day0 ?? e.x.w.starts)) / DAY) + 1)))?.on === 0)).length)), sum(realSides.map((e) => e.s.n))) });
  const cas = members.filter((p) => p.type === 'casual');
  row('casItem', 'залётный: получил за месяц хотя бы одну вещь', { v: P(cas.filter((p) => p.flow.firstItem !== null).length, cas.length) });
  row('casWar', 'залётный: атаковал хотя бы в одной битве', { v: P(cas.filter((p) => mineA.some((a) => a.by === p.id)).length, cas.length) });
  row('casStay', 'залётный: играет до конца месяца', { v: P(cas.filter(endOn).length, cas.length) });

  // ===== З. Дыры =====
  row = table('Z', 'З1. Гильдия-ферма против настоящих: награды на человека за месяц', [['n', 'игроков'], ['wars', 'битв'], ['win', 'побед'], ['tok', 'жетонов пришло'], ['it', 'вещей'], ['units', 'в единицах +4%'], ['chest', 'сундуков открыто']],
    '«Ферма» — донатер и две пустышки (вторые аккаунты: заходят, бьют один раз за битву и больше ничего).');
  const zRow = (key, lab, ps, gid) => {
    if (!ps.length) return;
    const mine = realSides.filter((e) => e.s.gid === gid);
    row(key, lab, { n: N(ps.length), wars: N(mine.length), win: P(mine.filter((e) => e.res > 0).length, mine.length), tok: N(mean(ps.map((p) => p.flow.tokWar + p.flow.tokChest))),
      it: N(mean(ps.map((p) => p.flow.itWar + p.flow.itChest + p.flow.itShop)), 1), units: N(mean(ps.map((p) => units(snap(p, days).have))), 1), chest: N(mean(ps.map((p) => p.flow.chests.length)), 1) });
  };
  for (const g of G) {
    const ps = members.filter((p) => p.gkey === g.key && endOn(p));
    if (g.key === 'farm') { zRow('farm:main', `«${g.name}»: донатер`, ps.filter((p) => p.type !== 'alt'), g.id); zRow('farm:alt', `«${g.name}»: пустышка`, ps.filter((p) => p.type === 'alt'), g.id); }
    else zRow(g.key, `«${g.name}»`, ps, g.id);
  }
  for (const t of ['payer']) { const ps = members.filter((p) => p.type === t && endOn(p) && p.gkey !== 'farm'); zRow(`t:${t}`, `донатеры в настоящих гильдиях`, ps, -1); }

  // ===== И. По неделям — для рассказа «как пройдёт месяц» =====
  row = table('I', 'И1. Игрок гильдии по неделям', [['lv', 'уровень'], ['power', 'сила команды'], ['tr', 'кубки'], ['it', 'вещей'], ['q7', 'из них +7%'], ['q10', '+10%'], ['tok', 'жетонов на руках'], ['lift', 'вещи к рейтингу, %'], ['on', 'ещё играют']],
    'На конец недели (неделя 0 — день перед созданием гильдий). Средние по тем, кто ещё играет.');
  typeRows((t, ps) => {
    for (let w = 0; w <= weeks; w++) {
      const d = Math.min(days, w * 7), act = ps.map((p) => snap(p, d)).filter((s) => s && s.on === 1);
      if (!act.length) continue;
      row(`${t}:${w}`, `${label(t)}, нед. ${w}`, { lv: N(mean(act.map((s) => s.lv))), power: N(mean(act.map((s) => s.power))), tr: N(mean(act.map((s) => s.tr))), it: N(mean(act.map((s) => sum(s.have))), 1),
        q7: N(mean(act.map((s) => s.have[1])), 1), q10: N(mean(act.map((s) => s.have[2])), 2), tok: N(mean(act.map((s) => s.tok))), lift: N(mean(act.map((s) => s.lift)), 1), on: Q(act.length, ps.length) });
    }
  }, members.filter((p) => p.type !== 'alt'));
  row = table('I', 'И2. Победы гильдий в битвах по неделям', Array.from({ length: weeks }, (_, i) => [`w${i + 1}`, `нед. ${i + 1}`]), 'Побед из битв недели (в неделе две битвы).');
  for (const g of G) {
    const mine = realSides.filter((e) => e.s.gid === g.id);
    if (!mine.length) continue;
    row(g.key, g.name, Object.fromEntries(Array.from({ length: weeks }, (_, i) => { const ws = mine.filter((e) => e.x.week === i + 1); return [`w${i + 1}`, P(ws.filter((e) => e.res > 0).length, ws.length)]; })));
  }

  // ===== Д. Долгий прогон: те же числа по всем неделям (для прогонов дольше месяца) =====
  const wcols = Array.from({ length: weeks }, (_, i) => [`w${i + 1}`, String(i + 1)]);
  const byWeek = (fn) => Object.fromEntries(Array.from({ length: weeks }, (_, i) => [`w${i + 1}`, fn(i + 1, Math.min(days, (i + 1) * 7))]));
  row = table('L', 'Л1. Уровень гильдии по неделям', wcols, 'На конец недели.');
  for (const g of G) row(g.key, g.name, byWeek((w, d) => N(gs(g.id, d)?.lv ?? null)));
  row = table('L', 'Л2. Очки недели гильдии', wcols, 'Сколько очков гильдия набрала за неделю (ступени сундука: ' + cfg.chest.tiers.join(' / ') + ').');
  for (const g of G) row(g.key, g.name, byWeek((w, d) => N(gs(g.id, d)?.wpts ?? null)));
  row = table('L', 'Л3. Вещи игрока в единицах +4% по неделям', wcols, 'Игроки гильдий, которые ещё играют. +7% — три единицы, +10% — девять; полный набор +10% на одну Mythic — 36 единиц.');
  const liveAt = (ps, d) => ps.map((p) => snap(p, d)).filter((s) => s && s.on === 1);
  typeRows((t, ps) => row(t, label(t), byWeek((w, d) => N(mean(liveAt(ps, d).map((s) => units(s.have))), 1))), members.filter((p) => p.type !== 'alt'));
  row = table('L', 'Л4. У какой доли игроков есть вещь +10%', wcols, '');
  typeRows((t, ps) => row(t, label(t), byWeek((w, d) => { const a = liveAt(ps, d); return Q(a.filter((s) => s.have[2] > 0).length, a.length); })), members.filter((p) => p.type !== 'alt'));
  row = table('L', 'Л5. Прибавка вещей к рейтингу подбора, %', wcols, '');
  typeRows((t, ps) => row(t, label(t), byWeek((w, d) => N(mean(liveAt(ps, d).map((s) => s.lift)), 1))), members.filter((p) => p.type !== 'alt'));
  row = table('L', 'Л6. Жетонов на руках', wcols, '');
  typeRows((t, ps) => row(t, label(t), byWeek((w, d) => N(mean(liveAt(ps, d).map((s) => s.tok))))), members.filter((p) => p.type !== 'alt'));
  row = table('L', 'Л7. Сколько игроков гильдий ещё играет', wcols, '');
  typeRows((t, ps) => row(t, label(t), byWeek((w, d) => Q(liveAt(ps, d).length, ps.length))), members.filter((p) => p.type !== 'alt'));
  row = table('L', 'Л8. Доля побед гильдии в битвах по неделям', wcols, '');
  for (const g of G) { const mine = realSides.filter((e) => e.s.gid === g.id); if (mine.length) row(g.key, g.name, byWeek((w) => { const ws = mine.filter((e) => e.x.week === w); return Q(ws.filter((e) => e.res > 0).length, ws.length); })); }

  // ===== Пересчёты «что было бы» =====
  row = table('S', 'С1. Тот же месяц с другим счётом битвы (пересчёт)', [['n', 'битв с разницей в людях от двух'], ['big', 'побеждает большая'], ['draw', 'ничьих'], ['diff', 'исход отличается от того, что был в прогоне']],
    'Гильдия против гильдии. Атаки те же, меняется только правило счёта. Правило самого прогона: до 16.11.2026 — «среднее × K», с 16.11 — «очки на участника».');
  const sz = rr.filter((x) => Math.abs(x.A.n - x.B.n) >= 2);
  for (const [rule, lab] of [['cap', 'очки на участника — в игре с 16.11.2026 (несделанная атака — ноль у обеих)'], ['avg', 'сумма, сверх K — среднее × K — 15–16.11.2026'], ['best', 'лучшие K атак — до 15.11.2026'], ['sum', 'просто сумма всех атак']]) {
    const res = sz.map((x) => { const a = scoreBy(x.A.att, x.k, x.A.n, rule), b = scoreBy(x.B.att, x.k, x.B.n, rule), big = x.A.n > x.B.n ? 1 : -1; return { win: Math.sign(a - b) * big, same: Math.sign(a - b) === Math.sign(x.A.score - x.B.score) }; });
    const dec = res.filter((e) => e.win !== 0);
    row(rule, lab, { n: perRun(sz.length), big: P(dec.filter((e) => e.win > 0).length, dec.length), draw: Q(res.filter((e) => e.win === 0).length, res.length), diff: Q(res.filter((e) => !e.same).length, res.length) });
  }
  row = table('S', 'С2. Те же недели с другими ступенями сундука (пересчёт)', [['tier', 'ступень в среднем'], ['zero', 'недель без сундука'], ['item', 'недель с вещью'], ['top', 'недель на верхней ступени'], ['tok', 'жетонов участнику за неделю']],
    'По очкам, которые гильдии набрали на самом деле. Жетоны — с надбавкой за уровень гильдии.');
  const gw = [];
  for (const g of G) for (let w = 1; w <= weeks; w++) { const s = gs(g.id, w * 7); if (s && s.n >= 1) gw.push(s); }
  for (const [k, lab] of [[1, 'как сейчас'], [0.7, 'ступени ×0,7'], [1.3, 'ступени ×1,3']]) {
    const ts = gw.map((s) => ({ t: tierOf(s.wpts, k), s }));
    const tok = (e) => (e.t ? cfg.chest.tokens[e.t - 1] * (cfg.chest.rich || []).reduce((m, x) => (e.s.lv >= x.level ? x.k : m), 1) : 0);
    row(String(k), lab, { tier: N(mean(ts.map((e) => e.t)), 2), zero: Q(ts.filter((e) => !e.t).length, ts.length), item: Q(ts.filter((e) => e.t >= cfg.chest.itemFrom).length, ts.length),
      top: Q(ts.filter((e) => e.t >= cfg.chest.tiers.length).length, ts.length), tok: N(mean(ts.map(tok))) });
  }
  return T;
}

// ---------- сведение прогонов и печать ----------
function merge(list) {
  const out = [];
  for (const T of list) T.forEach((t, i) => {
    const m = (out[i] ||= { sec: t.sec, title: t.title, note: t.note, cols: t.cols, rows: new Map() });
    for (const r of t.rows) { const e = m.rows.get(r.key) || { label: r.label, cells: {} }; for (const [k, c] of Object.entries(r.cells)) (e.cells[k] ||= []).push(c); m.rows.set(r.key, e); }
  });
  return out;
}
function print(tables, head = '') {
  for (const t of tables) {
    if (ONLY.length && !ONLY.includes(t.sec)) continue;
    const cols = t.cols.filter(([k]) => [...t.rows.values()].some((r) => r.cells[k]));
    console.log(`\n### ${t.title}\n`);
    console.log(`| ${head} | ${cols.map((c) => c[1]).join(' | ')} |`);
    console.log(`| --- | ${cols.map(() => '---').join(' | ')} |`);
    for (const r of t.rows.values()) console.log(`| ${r.label} | ${cols.map(([k]) => (r.cells[k] ? fmt(r.cells[k]) : '—')).join(' | ')} |`);
    if (t.note) console.log(`\n${t.note}`);
  }
}

// главные числа одного прогона — одной строкой на вариант (--compare)
function key(r) {
  const T = build(r), cell = (title, rowKey, col) => T.find((t) => t.title.startsWith(title))?.rows.find((x) => x.key === rowKey)?.cells[col];
  const days = r.meta.days;
  const rows = [];
  rows.push(['K', 'Битвы', {
    rr: cell('Б3', 'real', 'n'), blow: cell('Б3', 'real', 'blow'), close: cell('Б3', 'real', 'close'), bots: cell('Б3', 'bots', 'n'), bwin: cell('Б3', 'bots', 'gwin'),
    big: cell('Б2', 'size', 'win'), x15: cell('Б5', 'x15', 'big'), strong: cell('Б2', 'g1', 'win'), pts: cell('Г1', 'me', 'avg'), awin: cell('Г1', 'me', 'win'), unused: cell('Г3', 'all', 'unused'), none: cell('Г3', 'all', 'none'),
    down: cell('В1', 'all', 'down'), weakdown: cell('В1', 'weak', 'down'), flips: cell('Ж1', 'real', 'flips'),
  }, [['rr', 'битв гильдий'], ['blow', 'разгромов'], ['close', 'близких'], ['bots', 'битв с ботами'], ['bwin', 'побед над ботами'], ['big', 'побеждает большая (на 2+ человека)'], ['x15', 'большая в 1,5 раза'],
    ['strong', 'побеждает сильнейшая (на 5–10%)'], ['pts', 'очков за атаку'], ['awin', 'побед в атаках'], ['unused', 'атак не использовано'], ['none', 'сорвалось: нет целей'], ['down', 'атак сверх K опустили счёт'],
    ['weakdown', 'из них у слабейшей трети'], ['flips', 'смен лидера']]]);
  const g = Object.fromEntries(r.guilds.filter((x) => x.id).map((x) => [x.key, cell('Б1', x.key, 'win')]));
  rows.push(['W', 'Доля побед гильдий', g, r.guilds.filter((x) => x.id).map((x) => [x.key, x.name])]);
  const lv = Object.fromEntries(r.guilds.filter((x) => x.id).map((x) => [x.key, cell('А1', x.key, 'lv4')]));
  rows.push(['L', 'Уровень гильдии к концу', lv, r.guilds.filter((x) => x.id).map((x) => [x.key, x.name])]);
  const types = Object.keys(r.types);
  rows.push(['I', 'Вещей на игрока к концу месяца', Object.fromEntries(types.map((t) => [t, cell('А3', t, 'i4')])), types.map((t) => [t, r.types[t]])]);
  rows.push(['F', 'День первой вещи (медиана)', Object.fromEntries(types.map((t) => [t, cell('А4', t, 'd')])), types.map((t) => [t, r.types[t]])]);
  rows.push(['T', 'Жетоны: пришло за месяц на игрока', Object.fromEntries(types.map((t) => [t, cell('Е1', t, 'in')])), types.map((t) => [t, r.types[t]])]);
  rows.push(['U', 'Жетоны: потрачено от пришедшего', Object.fromEntries(types.map((t) => [t, cell('Е1', t, 'share')])), types.map((t) => [t, r.types[t]])]);
  rows.push(['R', 'Жетоны: остаток к концу', Object.fromEntries(types.map((t) => [t, cell('Е1', t, 'left')])), types.map((t) => [t, r.types[t]])]);
  rows.push(['X', 'Прибавка вещей к рейтингу, %', Object.fromEntries(types.map((t) => [t, cell('А3', t, 'lift')])), types.map((t) => [t, r.types[t]])]);
  void days;
  return rows;
}

if (COMPARE) {
  const variants = rest.map((a) => { const i = a.indexOf('='); return { name: a.slice(0, i), runs: a.slice(i + 1).split('+').map(load) }; });
  const tables = new Map();
  for (const v of variants) for (const r of v.runs) for (const [sec, title, cells, cols] of key(r)) {
    const t = tables.get(title) || { sec, title, cols, rows: new Map() };
    for (const c of cols) if (!t.cols.some((x) => x[0] === c[0])) t.cols.push(c);
    const e = t.rows.get(v.name) || { label: `${v.name} (${v.runs.length})`, cells: {} };
    for (const [k, c] of Object.entries(cells)) if (c) (e.cells[k] ||= []).push(c);
    t.rows.set(v.name, e); tables.set(title, t);
  }
  print([...tables.values()], 'вариант (прогонов)');
} else {
  const runs = rest.map(load);
  if (!runs.length) { console.error('нужны файлы отчётов guild-month'); process.exit(1); }
  const m = runs[0].meta;
  console.log(`Прогонов: ${runs.length} (зёрна ${runs.map((r) => r.meta.seed).join(', ')}), дней ${m.days}, мир ${m.world}, игроков ${m.players}` +
    `${m.part !== null ? `, участие ${m.part}` : ''}${m.target !== 'mix' ? `, цель ${m.target}` : ''}${m.weakskip ? ', слабые не бьют' : ''}${m.trim?.length ? `, обрезка состава: ${m.trim.join(', ')}` : ''}${m.set ? `, --set=${m.set}` : ''}`);
  print(merge(runs.map(build)));
  const ev = runs.flatMap((r) => r.events.map((e) => `зерно ${r.meta.seed}, день ${e.day}: ${e.what}`));
  if (ev.length && (!ONLY.length || ONLY.includes('Z'))) console.log('\n### З2. Что случилось по сценарию\n\n' + ev.map((e) => `- ${e}`).join('\n'));
  const ref = {};
  for (const r of runs) for (const [k, n] of Object.entries(r.refused || {})) ref[k] = (ref[k] || 0) + n;
  if (Object.keys(ref).length && !ONLY.length) console.log('\n### Отказы сервера, которых сценарий не ждал\n\n' + Object.entries(ref).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `- ${n} × ${k}`).join('\n'));
}
