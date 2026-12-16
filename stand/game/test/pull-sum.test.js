// Сводка под итогом десятки (07.12.2026, хозяин игры прислал запись с iPhone: «я открыл 10 круток и когда показывается информация
// а сборе в скок лег скок эпиков и тд скок в геншине осталось собрать, она очень резко появляется совсем не плавно … можешь
// сделать чтоб плавно было все»). Окно итога прижато к низу экрана (не выше 92vh), и сводку вставляли под сетку, когда карты уже
// сели: окно за один кадр вырастало вверх на её высоту (на записи — сдвиг всего окна на ~66 px, «Ещё 10 / Готово» ушли за край),
// потом 0,45 с пустой полосы. Теперь окно, открытое под сценой пака, получает сводку сразу — невидимой, а когда карты сели, она
// проявляется на месте. Код берётся из public/app.js как есть и выполняется с подставной страницей: то, что легко сломать
// следующей правкой, не заметив.
// 1. Под сценой пака сводка встаёт в том же вызове, что и окно, невидимой; потом только проявляется — второй раз не вставляется,
//    разметка та же, что у обычной сводки; окно ищется только в #overlay.
// 2. Сборка упала — ничего не вставлено и метки нет: в конце сводку соберут, как раньше. Без сцены пака — обычная сводка сразу.
// 3. Итог, вернувшийся из карточки (ux-back), — второй сводки нет; невидимая из снимка окна — проявляется.
// 4. Обвязка: места карт для полёта меряются после вставки (в том же вызове), проявление — до того, как снова работают нажатия
//    по картам (в снимок S.pullBack попадает проявленная сводка).
// 5. Стили: невидимая — прозрачностью .0015 (нарисована, не visibility), шкала стоит; проявление — те же rise и uxSqBar, без
//    прежней паузы, только в живом окне (не ux-back, не «призраки» в body); .lite — короче; «меньше движения» — без движения;
//    всё, что движется в сводке, — opacity и transform, без вечных и без :is().
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8').replace(/\r\n/g, '\n');
const APP = read('app.js'), FX = read('fx.js');
const END = '\n}\n'; // конец функции верхнего уровня
const cut = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, `нет «${from}»`); const b = src.indexOf(to, a); assert.ok(b > a, `нет «${to}» после «${from}»`); return src.slice(a, b); };

// pullSummary и pullVerses из app.js с подставной страницей: сетка итога — 10 открытых карт, вставка «afterend» — новый сосед
const SUM_SRC = cut(APP, '\nfunction pullSummary(', '\n// Карта собрана из осколков');
const node = (html) => {
  const cls = new Set(/^<div class="([^"]*)"/.exec(html.trim())[1].split(' '));
  return { html, classList: { contains: (c) => cls.has(c), replace: (a, b) => (cls.delete(a) ? (cls.add(b), true) : false) }, get className() { return [...cls].join(' '); } };
};
const RS = ['legendary', 'epic', 'rare', 'rare', 'common', 'common', 'common', 'common', 'common', 'common'];
const makeSum = ({ sorted = '', next = null, verseCards = null } = {}) => {
  const flips = RS.map((r) => ({ dataset: { r }, classList: { contains: (c) => c === 'open' } }));
  const btns = { classList: { contains: () => false } }; // за сеткой — кнопки «Ещё 10 / Готово»
  const grid = { dataset: sorted ? { sorted } : {}, nextElementSibling: next || btns, inserted: [],
    querySelectorAll: (s) => (s === '.flip' ? flips : []),
    insertAdjacentHTML(where, html) { assert.equal(where, 'afterend'); const n = node(html); this.nextElementSibling = n; this.inserted.push(n); } };
  const T = { grid, asked: [], verseCards: verseCards || ((vid) => Array.from({ length: 15 }, (_, i) => ({ id: `${vid}-${i + 1}` }))) };
  T.S = { lastPull: RS.map((r, i) => ({ id: `genshin-${i + 1}`, isNew: !i, unlocked: !i, shards: i ? 2 : 0 })), lastPullKind: 'verse',
    CARDS: Object.fromEntries(RS.map((r, i) => [`genshin-${i + 1}`, { verse: 'genshin', rarity: r }])),
    VERSES: { genshin: { name: 'Геншин Импакт', color: '#7fd1ff' } },
    roster: { rarity: Object.fromEntries(['mythic', 'legendary', 'epic', 'rare', 'common'].map((r) => [r, { label: r[0].toUpperCase() + r.slice(1) }])) },
    me: { cards: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`genshin-${i + 1}`, { unlocked: true }])) } };
  const pullSummary = new Function('T', `const S = T.S, RARITY_ORDER = ['mythic', 'legendary', 'epic', 'rare', 'common'];
    const $ = (sel) => { T.asked.push(sel); return /\\.pull-res:not\\(\\.one\\)$/.test(sel) ? T.grid : null; };
    const esc = (s) => String(s), fmt = (n) => String(n), $t = (s, ...a) => s.replace(/\\{(\\d+)\\}/g, (_, k) => a[k]);
    const VICON = (id) => '<img alt="" data-v="' + id + '">';
    const verseCards = (vid) => T.verseCards(vid);
    ${SUM_SRC}
    return pullSummary;`)(T);
  return { T, grid, pullSummary };
};

test('под сценой пака: сводка встаёт сразу невидимой, потом только проявляется — без второй вставки, разметка та же', () => {
  const E = makeSum();
  E.pullSummary(true); // openResults(true): окно открылось под сценой, места карт ещё не отданы полёту
  assert.equal(E.grid.inserted.length, 1, 'сводка вставлена в том же вызове, что и окно');
  const sum = E.grid.nextElementSibling;
  assert.equal(sum.className, 'pull-sum ux-sum-hold', 'сразу за сеткой, перед кнопками, невидимой');
  assert.equal(E.grid.dataset.sorted, '1');
  E.pullSummary(true); // повторный вызов с hold ничего не добавляет и не проявляет
  assert.equal(E.grid.inserted.length, 1);
  assert.equal(sum.className, 'pull-sum ux-sum-hold');
  E.pullSummary(); // fx.openPack кончился: карты сели
  assert.equal(E.grid.inserted.length, 1, 'после посадки карт ничего не вставляется — окно не меняет высоту');
  assert.equal(E.grid.nextElementSibling, sum);
  assert.equal(sum.className, 'pull-sum ux-sum-in', 'проявляется та же сводка');
  E.pullSummary(); // вернулись из карточки — ничего нового
  assert.equal(E.grid.inserted.length, 1);
  assert.equal(sum.className, 'pull-sum ux-sum-in');
  assert.ok(E.T.asked.length && E.T.asked.every((s) => s === '#overlay .pull-res:not(.one)'), 'только живое окно: «призраки» окна лежат в body, у одной карты сводки нет');
  // та же сводка, что и без сцены пака: отличается только классом
  const P = makeSum();
  P.pullSummary();
  assert.equal(P.grid.inserted.length, 1);
  assert.equal(P.grid.nextElementSibling.className, 'pull-sum', 'пак пропустили или «меньше движения» — обычная сводка, как раньше');
  assert.equal(sum.html.replace(' ux-sum-hold', ''), P.grid.nextElementSibling.html);
  assert.match(sum.html, /Legendary ×1.*Epic ×1.*Rare ×2.*Common ×6/s);
  assert.match(sum.html, /новых: 1 · открыто карт: 1 · осколков: \+18/);
  assert.match(sum.html, /Геншин Импакт.*6\/15 <em>\+1<\/em>/s);
  assert.match(sum.html, /--p:0\.400;--p0:0\.333/, 'шкала верса доезжает от прежнего');
});

test('сборка под сценой пака упала: ничего не вставлено и метки нет — в конце сводку собирают, как раньше', () => {
  let boom = true;
  const E = makeSum({ verseCards: (vid) => { if (boom) throw new Error('нет верса'); return Array.from({ length: 15 }, (_, i) => ({ id: `${vid}-${i + 1}` })); } });
  assert.throws(() => E.pullSummary(true)); // в openResults(true) это ловит try/catch — окно и полёт карт не страдают
  assert.equal(E.grid.inserted.length, 0);
  assert.equal(E.grid.dataset.sorted, undefined, 'метка — только после вставки');
  boom = false;
  E.pullSummary();
  assert.equal(E.grid.inserted.length, 1, 'сводка всё же появляется');
  assert.equal(E.grid.nextElementSibling.className, 'pull-sum', 'обычная — видна сразу, без hold');
});

test('итог, вернувшийся из карточки (ux-back): второй сводки нет; невидимая из снимка окна — проявляется', () => {
  const shown = node('<div class="pull-sum ux-sum-in">…</div>');
  const A = makeSum({ sorted: '1', next: shown });
  A.pullSummary();
  assert.equal(A.grid.inserted.length, 0);
  assert.equal(shown.className, 'pull-sum ux-sum-in');
  const held = node('<div class="pull-sum ux-sum-hold">…</div>');
  const B = makeSum({ sorted: '1', next: held });
  B.pullSummary();
  assert.equal(B.grid.inserted.length, 0);
  assert.equal(held.className, 'pull-sum ux-sum-in', 'снимок с невидимой сводкой — она встаёт видимой (под ux-back без движения)');
  const plain = node('<div class="pull-sum">…</div>'); // сводка без сцены пака — без классов
  const C = makeSum({ next: plain });
  C.pullSummary();
  assert.equal(C.grid.inserted.length, 0, 'сводка уже есть, даже без метки на сетке — вторая не вставляется');
  assert.equal(plain.className, 'pull-sum');
});

test('обвязка: сводка — до того, как места карт отданы полёту; проявление — до того, как снова работают нажатия по картам', () => {
  const show = cut(APP, 'async function showPullResults(', END);
  const branch = cut(show, '    if (handoff) {', '\n    }\n');
  assert.ok(branch.indexOf("classList.add('handoff')") < branch.indexOf('pullSummary(true)'), 'в окне под сценой пака — сразу');
  assert.match(branch, /try \{ pullSummary\(true\); \} catch \(e\) \{ console\.error\(e\); \}/, 'сбой сводки не оставляет игрока без окна');
  assert.equal((show.match(/pullSummary\(true\)/g) || []).length, 1, 'hold — только под сценой пака');
  // места карт берутся после openResults(true) — уже со сводкой в окне; flyToTargets меряет их один раз, до первого await
  assert.match(show, /handoff: one \? null : \(\) => \{ openResults\(true\); return results\.map\(/);
  assert.match(FX, /try \{ targets = handoff\(\) \|\| \[\]; \} catch \{\}\n\s+await flyToTargets\(wrap, targets\);/);
  const fly = cut(FX, 'async function flyToTargets(', END);
  assert.ok(fly.indexOf('t.getBoundingClientRect()') > 0 && fly.indexOf('t.getBoundingClientRect()') < fly.indexOf('await '), 'места карт — в начале полёта, без ожидания');
  assert.ok(show.endsWith("  openResults();\n  tut.emit('flipped');\n  pullSummary();"), 'карты сели — сводка проявляется');
  // пока S.openingPack, нажатие по карте не снимает окно в S.pullBack — снимок всегда с проявленной сводкой
  const pack = cut(APP, 'async function pullPack(', END);
  assert.ok(pack.indexOf('await showPullResults(') > 0 && pack.indexOf('await showPullResults(') < pack.indexOf('S.openingPack = false;'));
  const card = cut(APP, '  pullCard: (d, el) => {', '\n  },\n');
  assert.ok(card.indexOf('if (!sh || !S.CARDS[d.id] || S.openingPack) return;') > 0 && card.indexOf('if (!sh || !S.CARDS[d.id] || S.openingPack) return;') < card.indexOf('S.pullBack = {'));
  const back = cut(APP, '  const back = S.pullBack;', '\n    return;\n');
  assert.ok(back.indexOf("sh.classList.add('ux-back')") > 0 && back.indexOf("sh.classList.add('ux-back')") < back.indexOf('pullSummary();'), 'итог из карточки — ux-back до проявления');
});

// ---- стили: правила по файлам в порядке index.html, с тем, в каком @media они стоят ----
const SHEETS = [...read('index.html').matchAll(/<link rel="stylesheet" href="\/([\w.-]+\.css)">/g)].map((m) => m[1]);
function parseCss(css, f) {
  const out = [];
  const walk = (s, media) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1, j = open + 1;
      for (; j < s.length && depth; j++) { if (s[j] === '{') depth++; else if (s[j] === '}') depth--; }
      const body = s.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head.replace(/\s+/g, ' '));
      else if (head.startsWith('@keyframes')) out.push({ f, kf: head.slice(10).trim(), body, media });
      else if (!head.startsWith('@')) out.push({ f, sel: head.replace(/\s+/g, ' '), sels: head.split(',').map((x) => x.trim().replace(/\s+/g, ' ')), body: body.trim(), media });
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ''), '');
  return out;
}
const ALL = SHEETS.flatMap((f) => parseCss(read(f), f).map((r, k) => ({ ...r, k })));
const RULES = ALL.filter((r) => r.sel);
const NO_PREF = '@media (prefers-reduced-motion: no-preference)', REDUCE = '@media (prefers-reduced-motion: reduce)';
const find = (sel, media = '', f = 'skin.css') => { const r = RULES.filter((x) => x.f === f && x.media === media && x.sels.includes(sel)); assert.equal(r.length, 1, `${f}${media ? ` ${media}` : ''}: одно правило «${sel}»`); return r[0]; };
// у двух @keyframes с одним именем действует последнее (порядок стилей — как в index.html)
const keyframes = (name) => {
  const all = ALL.filter((r) => r.kf === name);
  assert.ok(all.length, `нет @keyframes ${name}`);
  return all[all.length - 1].body;
};
const kfProps = (name) => [...new Set([...keyframes(name).matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]).filter((p) => p !== 'animation-timing-function'))];
// «animation: имя длина [кривая] [задержка] заливка»
const anim = (body) => {
  const m = /(?:^|;)\s*animation:\s*([^;]+);/.exec(body);
  if (!m || m[1].trim() === 'none') return null;
  const parts = m[1].trim().match(/cubic-bezier\([^)]*\)|\S+/g);
  const times = parts.filter((p) => /^[\d.]+m?s$/.test(p)).map((p) => (p.endsWith('ms') ? parseFloat(p) / 1000 : parseFloat(p)));
  return { name: parts[0], dur: times[0], delay: times[1] || 0, fill: parts.find((p) => /^(backwards|forwards|both|none)$/.test(p)) || '', raw: m[1].trim() };
};
// вес селектора [id, классы, теги]: хватает для классов, :not(), потомков и >
const spec = (sel) => {
  let s = sel, r = [0, 0, 0];
  s = s.replace(/:not\(([^()]*)\)/g, (_, x) => { const m = spec(x); r = r.map((v, k) => v + m[k]); return ' '; });
  r[0] += (s.match(/#[\w-]+/g) || []).length;
  r[1] += (s.match(/\.[\w-]+|:(?!:)[\w-]+/g) || []).length;
  r[2] += (s.replace(/[.#:][\w-]+/g, ' ').match(/(?:^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return r;
};
const heavier = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const LIVE = '#overlay .sheet:not(.ux-back) > .pull-sum.ux-sum-in';

test('стили: невидимая сводка нарисована и стоит; проявление — тот же rise, сразу и не дольше 0,7 с; шкала — тот же uxSqBar раньше', () => {
  const hold = find('.pull-sum.ux-sum-hold').body;
  assert.match(hold, /opacity: \.0015;/, 'как лицо карты перед разворотом (FLIP.hid): нарисовано, но не видно — первая отрисовка не падает на проявление');
  assert.match(hold, /animation: none;/);
  assert.doesNotMatch(hold, /visibility|display/);
  // вне @media — без движения: и ждущая, и проявленная (в копиях окна и в итоге из карточки она так и стоит)
  const still = find('.pull-sum.ux-sum-in');
  for (const s of ['.pull-sum.ux-sum-hold .pull-vp-bar > i', '.pull-sum.ux-sum-in', '.pull-sum.ux-sum-in .pull-vp-bar > i']) assert.ok(still.sels.includes(s), s);
  assert.equal(still.body, 'animation: none;');
  // проявление — только в живом окне, при обычном движении
  const go = anim(find(LIVE, NO_PREF).body);
  const plain = anim(find('.pull-sum', '', 'fx.css').body);
  assert.equal(go.name, plain.name, 'то же движение, что у обычной сводки');
  assert.deepEqual(kfProps(go.name).sort(), ['opacity', 'transform']);
  assert.ok(go.dur <= 0.7 && go.delay === 0 && go.fill === 'backwards', go.raw);
  const bar = anim(find(`${LIVE} .pull-vp-bar > i`, NO_PREF).body), bar0 = anim(find('.pull-vp-bar > i').body);
  assert.equal(bar.name, bar0.name, 'шкала — прежняя анимация');
  assert.ok(bar.delay < bar0.delay && bar.delay >= go.dur * 0.3 && bar.fill === 'backwards', `шкала трогается, когда плашка почти видна: ${bar.raw}`);
  // settle (fx.js) перезапускает вечные украшения карт через 1,2 с, если конечное доиграло
  assert.match(FX, /settleTimer = setTimeout\(settle, 1200\);/);
  assert.ok(Math.max(go.dur, bar.delay + bar.dur) <= 1.2, 'проявление доигрывает до первой проверки settle');
  // .lite — короче и одной прозрачностью
  const lite = find(`html.lite ${LIVE}`, NO_PREF);
  const la = anim(lite.body);
  assert.ok(la.dur < go.dur && la.delay === 0 && la.fill === 'backwards', la.raw);
  assert.deepEqual(kfProps(la.name), ['opacity']);
  assert.ok(heavier(spec(lite.sel), spec(LIVE)) > 0, 'правило .lite перебивает обычное');
});

test('стили: «призраки» окна, итог из карточки и «меньше движения» — без движения; всё движение сводки — opacity и transform', () => {
  // живое окно — в #overlay и без ux-back: копии окна (closeSheet — .sheet-ghost, sheetSwap — .ux-swap-ghost) лежат в body
  for (const f of ['function closeSheet() {', "function sheetSwap(open, hide = '') {"]) assert.ok(cut(APP, f, END).includes('document.body.append(ghost);'), f);
  const moving = RULES.filter((r) => /\.pull-sum|\.pull-vp/.test(r.sel) && anim(r.body));
  for (const r of moving) {
    const pre = r.f === 'fx.css' && r.sel === '.pull-sum' || r.f === 'skin.css' && r.sel === '.pull-vp-bar > i'; // обычная сводка, как была
    if (!pre) for (const s of r.sels) assert.ok(s.startsWith(LIVE) || s.startsWith(`html.lite ${LIVE}`), `${r.f}: «${s}» — движение только в живом окне`);
    if (!pre) assert.equal(r.media, NO_PREF, `${r.sel}: при «меньше движения» — без движения`);
    const a = anim(r.body);
    assert.doesNotMatch(a.raw, /infinite|forwards|both/, `${r.f}: ${r.sel}`);
    assert.deepEqual(kfProps(a.name).filter((p) => p !== 'opacity' && p !== 'transform'), [], `${r.f}: ${r.sel} — @keyframes ${a.name}`);
    assert.doesNotMatch(r.sel, /:is\(|:where\(|:has\(/, 'без :is() — в Chrome 85–87 правило с ним пропадает целиком');
  }
  assert.ok(!RULES.some((r) => /\.pull-sum|\.pull-vp/.test(r.sel) && /transition/.test(r.body)), 'переходов у сводки нет');
  // обычная сводка (пак пропустили) в копиях окна — стоит: правило копий весомее прежних
  const ghost = find('.sheet-ghost .pull-sum');
  assert.equal(ghost.body, 'animation: none;');
  for (const s of ['.ux-swap-ghost .pull-sum', '.sheet-ghost .pull-vp-bar > i', '.ux-swap-ghost .pull-vp-bar > i']) assert.ok(ghost.sels.includes(s), s);
  assert.ok(heavier(spec('.ux-swap-ghost .pull-sum'), spec('.pull-sum')) > 0 && heavier(spec('.sheet-ghost .pull-vp-bar > i'), spec('.pull-vp-bar > i')) > 0);
  // «меньше движения»: общее правило fx.css укорачивает анимации, но не задержки — сводка без анимации вовсе
  const red = find('.pull-sum', REDUCE);
  assert.ok(red.sels.includes('.pull-vp-bar > i') && red.body === 'animation: none;');
  const base = find('.pull-vp-bar > i');
  assert.ok(red.k > base.k, 'тот же вес — правило «меньше движения» ниже прежнего');
  // прежние правила итога из карточки на месте
  assert.ok(RULES.some((r) => r.f === 'skin.css' && r.sel === '.sheet.ux-back .pull-vp-bar > i' && r.body === 'animation: none;'));
});
