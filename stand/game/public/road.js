// Путь наград (26.11.2026, хозяин игры прислал запись «Пути трофеев» из Clash Royale: «разбери и сделай нам такой же путь с
// наградами чтоб челы могли поднимать кубки и забирать»). Окно во весь экран: дорога снизу (0 трофеев) вверх (последний
// остров). Между островами — плитки: подиум этого острова (тот же, что в бою), на нём награда; открытую забирают нажатием.
// Слева шкала трофеев: золотом — докуда игрок дошёл сейчас, тусклым золотом — его лучший результат (плитки по нему и
// открываются: сброс сезона наград не отнимает), на шкале — метка игрока. У острова — картинка, порог трофеев, прибавка к
// искрам, награда за первое прибытие (её по-прежнему выдаёт конец боя) и что на острове открывается.
// Сервер — server/game/road.js: плитки — S.roster.road (нет поля — старый сервер — открывается прежний список островов),
// что у игрока — S.me.road { best, got, ready }, запрос road/claim { at } или { all: true }.
// Обработчики — с приставкой road, классы стилей — rd- (блок ROAD26 в конце skin.css); своих полей в S нет.
// Разбор 27.11.2026 (хозяин игры: «Все пункты»; стили — блок ROAD27 в skin.css): закрытые награды читаются, пики пути (осколки
// на выбор) крупнее и в свете своей редкости, ближайшая закрытая — «ещё N» вместо замка, путь открывается так, чтобы ждущая
// награда была на экране, шкала доливается с прошлого раза, награда уходит в кошелёк под шапкой, «Забрать всё» — окно-итог,
// выбор тянки возвращает в путь, «Забрать» в итоге боя забирает, текущий остров — живой.
import { $t } from '/i18n.js';
import { LOOKS } from '/cosmetics.js';

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
// Отметки плитки и замок острова — нарисованные значки (переоформление 26.11.2026, блок ROAD27 в skin.css): «получено» —
// печать с галочкой, «закрыто» — замок с сердечком-скважиной, у каждого острова свои, в его материале (хозяин игры: «на
// получено можем другой значок сделать», «и значок получения тоже для каждого свой», «и замочки»; visuals/road/<остров>-got.webp
// и -lock.webp). Остров без своих — общие: сургучная печать (visuals/road/got.webp) и замок-сердце пропуска сезона.
const MARKS = new Set(['atlantis', 'beach', 'dragon', 'ice', 'inferno', 'mirror', 'neon', 'oasis', 'olympus', 'rookie', 'sakura', 'sky', 'throne']);
const imgOk = (id) => `<img class="rd-ok" src="${MARKS.has(id) ? `/visuals/road/${id}-got.webp` : '/visuals/road/got.webp'}?v=1" alt="" draggable="false">`;
const imgLock = (cls, id) => `<img class="${cls}" src="${MARKS.has(id) ? `/visuals/road/${id}-lock.webp` : '/visuals/icons/lock.webp'}?v=1" alt="" draggable="false">`;
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5.5 14.5 12 8l6.5 6.5"/></svg>';
// подиумы островов — те же файлы и те же адреса, что в бою (battle.css): браузер берёт их из кэша
const BASE_V = { rookie: 2 };
// Подставки плиток — у каждого острова своя (26.11.2026, хозяин игры: «подставку давай кастомную к каждому острову»;
// visuals/road/<остров>-stand.webp, 720 × 176, Nano Banana Pro — tools/prompts/road.md); острова без своей — подиум из боя.
// Рама картинки острова и рамка награды — тоже свои (правила по data-scene в блоке ROAD27 skin.css).
const STANDS = new Set(['rookie', 'beach', 'neon', 'sakura', 'ice', 'oasis', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne']);

export function createRoad(ctx) {
  const { S, api, esc, fmt, fx, ICON, IC, rewardBadges, rewardSummary, openClaims, openSheet, closeSheet, showUnder, haptic, myAva, playerAva, openPlayer, keepSheet, sheetBack, render, leaveBattle, sfx } = ctx;
  const $ = (q, el = document) => el.querySelector(q);

  const tiles = () => S.roster?.road;
  // путь есть, если сервер его умеет (плитки в настройках игры и своё поле в профиле)
  const on = () => Array.isArray(tiles()) && tiles().length > 0 && !!S.me?.road;
  const ready = () => (on() ? S.me.road.ready || 0 : 0);
  // back — путь закрыт ради выбора тянки и вернётся на то же место (п. 8); walT — когда спрятать кошелёк под шапкой (п. 6)
  let busy = false, closing = false, io = [], back = null, walT = 0;
  const still = () => fx.reduced || fx.lite; // без движения: «меньше движения» и лёгкий режим

  // Узлы пути снизу вверх: острова (их пороги) и плитки между ними
  function nodes() {
    const isl = S.roster.islands.map((x, i) => ({ k: 'isl', at: x.from, i }));
    const idx = (at) => { let k = 0; S.roster.islands.forEach((x, i) => { if (at >= x.from) k = i; }); return k; };
    return [...isl, ...tiles().map((t) => ({ k: 'tile', at: t.at, reward: t.reward, i: idx(t.at) }))].sort((a, b) => a.at - b.at || (a.k === 'isl' ? -1 : 1));
  }
  // Сколько строки узла n залито на шкале при t трофеях (0…1 снизу вверх). Порог узла — посередине его строки, край строки
  // — посередине между порогами соседних узлов; выше последнего острова дороги нет — у него запас в 500 трофеев.
  function fill(list, n, t) {
    const L = list[n].at;
    const lo = n > 0 ? (list[n - 1].at + L) / 2 : -Infinity;
    const hi = n < list.length - 1 ? (L + list[n + 1].at) / 2 : L + 500;
    if (t >= hi) return 1;
    if (t <= lo) return 0;
    return t < L ? 0.5 * (t - lo) / (L - lo) : 0.5 + 0.5 * (t - L) / (hi - L);
  }

  // Что открывается на острове i (как в сцене «Новый остров»): Испытания, обмен, перековка, ячейки способностей, рамка
  function opens(i) {
    const R = S.roster, out = [];
    if (S.me.abyss?.on ? S.me.abyss.island === i : S.me.trials?.island === i) out.push(S.me.abyss?.on ? $t('Бездна') : $t('Испытания')); // Бездна — с 03.12.2026
    if (R.trade?.minIsland === i) out.push($t('Обмен с друзьями'));
    if (R.forge?.bigIsland === i) out.push($t('Перековка Legendary и Mythic'));
    (R.abilities?.islands || []).forEach((k, n) => { if (k === i) out.push($t('{0}-я ячейка способностей', n + 2)); });
    const look = LOOKS.find((l) => l.group === 'islands' && l.island === i);
    if (look) out.push($t('Рамка «{0}»', esc($t(look.name))));
    // вершина пути (27.11.2026): у Звёздного трона — титул «Звёздная королева» (TITLES.throne, выдаёт checkTitles на сервере)
    if (fx.islandScene(i).id === 'throne' && R.titles?.throne) out.push($t('Титул «{0}»', esc(R.titles.throne)));
    return out;
  }

  const stateOf = (at, R) => (R.has.has(at) ? 'got' : at <= R.best ? 'ready' : 'lock');
  // Сколько трофеев до плитки — от нынешних, а не от лучших: после сброса сезона плитка выше лучшего результата откроется,
  // только когда трофеи снова до неё дойдут. «ещё N» стоит у ближайшей закрытой вместо замка (п. 4) и на миг появляется у
  // любой закрытой по нажатию (п. 9: раньше — плашка внизу с галочкой «готово»)
  const needOf = (at) => Math.max(1, at - (Number(S.me.trophies) || 0));
  const nxHtml = (at) => `<span class="rd-nx">${IC('trophy')}<b>${$t('ещё {0}', fmt(needOf(at)))}</b></span>`;
  const nextAt = (best) => tiles().find((t) => t.at > best)?.at;
  // что с наградой сейчас: забрать / получена / закрыта (плитка и sync после «забрать» — одна разметка); nx — «следующая»
  const markOf = (st, id, at, nx) => (st === 'ready' ? `<span class="rd-go">${$t('Забрать')}</span>` : st === 'got' ? imgOk(id) : nx ? nxHtml(at) : imgLock('rd-lk', id));
  const base = (id) => (STANDS.has(id) ? `/visuals/road/${id}-stand.webp?v=1` : `/battle/${id}-base.webp?v=${BASE_V[id] || 1}`);
  const podSize = (id) => (STANDS.has(id) ? 'width="720" height="176"' : 'width="480" height="112"');
  const marker = (f) => `<span class="rd-me" style="--y:${f.toFixed(4)}" aria-label="${$t('Ты здесь')}"><span class="rd-me-a">${myAva()}</span></span>`;
  // табличка в две строки и в пределах шкалы: в строку («🏆 рекорд 3 500») она заходила на рамку награды слева и закрывала её
  const recHtml = (g, best) => `<span class="rd-rec" style="--y:${g.toFixed(4)}" aria-label="${$t('Рекорд: {0}', fmt(best))}"><small>${$t('рекорд')}</small><b>${fmt(best)}</b></span>`;
  const CHEV = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M6.5 9.5 12 15l5.5-5.5"/></svg>';
  const railOf = (f, g, inner) => `<div class="rd-rail" style="--f:${f.toFixed(4)};--g:${g.toFixed(4)}"><i class="rd-g"></i><i class="rd-f"></i>${inner}</div>`;

  // Плитка: подиум острова, на нём с одной стороны награда, с другой — что с ней сейчас (забрать / получена / закрыта);
  // стороны чередуются, как в записи. Вся плитка — кнопка.
  function tileHtml(n, k, R, me) {
    const sc = fx.islandScene(n.i), st = stateOf(n.at, R), b = rewardBadges(n.reward)[0];
    const side = k % 2 ? 'r' : 'l';
    // осколки на выбор: под числом — редкость её цветом («оск. Legendary» в плашку не помещается; что это осколки, видно по значку)
    const pick = n.reward.pick;
    const cap = pick ? `<small class="rd-q-${pick.rarity}">${esc(S.roster.rarity[pick.rarity]?.label || '')}</small>` : `<small>${b.t}</small>`;
    // пик пути (п. 3) — осколки на выбор: рамка крупнее, за ней ровный свет редкости, редкость — табличкой; nx — «следующая»
    const nx = st === 'lock' && n.at === R.next;
    // --sl — свет острова за подиумом (цвет сцены с прозрачностью: color-mix есть не у всех телефонов)
    return `<div class="rd-row rd-t ${st} ${side}${pick ? ' peak' : ''}${nx ? ' next' : ''}${me ? ' rd-here' : ''}" data-at="${n.at}" data-scene="${sc.id}" style="--sl:${sc.light}3d">
      ${railOf(R.f(k), R.g(k), `<i class="rd-dot${pick ? ' gem' : ''}">${pick ? IC(`shard-${pick.rarity}`) : ''}</i>${R.rec === n.at ? '' : `<b class="rd-n">${fmt(n.at)}</b>`}${me}`)}
      <button class="rd-tile" data-a="roadClaim" data-at="${n.at}" aria-label="${$t('Награда на {0} трофеев: {1}', fmt(n.at), esc(rewardSummary(n.reward)))}">
        <img class="rd-pod" src="${base(sc.id)}" alt="" ${podSize(sc.id)} loading="lazy" decoding="async" draggable="false">
        <span class="rd-rw${b.rc ? ' rar' : ''}"${b.rc ? ` style="--rc:${b.rc}"` : ''}><i>${b.ic}</i><b>${b.n}</b>${cap}</span>
        <span class="rd-st">${markOf(st, sc.id, n.at, nx)}</span>
      </button>
    </div>`;
  }

  // Остров: картинка, номер и название, порог трофеев, прибавка к искрам, награда за первое прибытие и что открывается
  function islHtml(n, k, R, me) {
    const m = S.me, x = S.roster.islands[n.i], sc = fx.islandScene(n.i), total = S.roster.islands.length;
    const cur = m.island.index === n.i, open = R.best >= x.from;
    const had = (m.islandGot ?? -1) >= n.i;
    const first = x.firstReward ? rewardBadges(x.firstReward) : [];
    const perks = opens(n.i);
    const chips = [`<span class="rd-cup">${IC('trophy')}<b>${fmt(x.from)}</b></span>`];
    if (x.bonus) chips.push(`<span class="rd-perk">${$t('+{0}% искр', Math.round(x.bonus * 100))}</span>`);
    if (x.noLoss) chips.push(`<span class="rd-perk soft">${$t('без потери трофеев')}</span>`);
    const tag = cur ? `<em class="rd-tag">${$t('Ты здесь')}</em>` : open ? '' : imgLock('rd-tag lock', sc.id);
    // текущий остров — живой (п. 9): тот же ролик, что на арене, и адрес тот же — ролик один на двоих и, пока путь открыт,
    // стоит здесь (fx.js loopAttach: окно поверх страницы держит ролик у себя); в лёгком режиме и «меньше движения» — картинка
    const live = cur && fx.LOOP_ISLANDS?.has(sc.id) ? ` data-loop="/islands/${sc.id}.mp4?v=5" data-loop-class="rd-isl-video"` : '';
    return `<section class="rd-row rd-isl${cur ? ' cur' : ''}${open ? '' : ' lock'}" data-at="${x.from}" data-scene="${sc.id}" style="--scene-light:${sc.light}">
      ${railOf(R.f(k), R.g(k), `<i class="rd-node" style="--i:${n.i}"></i>${me}`)}
      <div class="rd-ib">
        <div class="rd-pic"><img src="/islands/${sc.id}.webp?v=${fx.islandV(sc.id)}" alt="" width="1280" height="720" loading="lazy" decoding="async" draggable="false"${live}>${tag}</div>
        <div class="rd-plate"><small>${$t('Остров {0} из {1}', n.i + 1, total)}</small><b>${esc(x.name)}</b></div>
        <div class="rd-chips">${chips.join('')}</div>
        ${first.length ? `<div class="rd-first${had ? ' got' : ''}"><small>${$t('За первое прибытие')}</small><div class="rd-fw">${first.map((b) => `<span class="rd-r${b.rc ? ' rar' : ''}"${b.rc ? ` style="--rc:${b.rc}"` : ''}><i>${b.ic}</i><b>${b.n}</b></span>`).join('')}${had ? `<i class="rd-had">${CHECK}</i>` : ''}</div></div>` : ''}
        ${perks.length ? `<div class="rd-opens"><small>${$t('Открывается')}</small><div class="rd-ol">${perks.map((p) => `<span>${p}</span>`).join('')}</div></div>` : ''}
      </div>
    </section>`;
  }

  function dockHtml() {
    const n = ready();
    return `${n ? `<button class="btn gold rd-all" data-a="roadClaimAll"><span>${$t('Забрать всё · {0}', n)}</span></button>` : ''}<button class="btn primary rd-close" data-a="roadClose">${$t('ОК')}</button>`;
  }

  function html() {
    const m = S.me, list = nodes(), t = m.trophies, best = Math.max(m.road.best || 0, t);
    const R = { best, has: new Set(m.road.got || []), f: (k) => fill(list, k, t), g: (k) => fill(list, k, best), next: nextAt(best) };
    // метка игрока — в строке узла, чья часть шкалы залита не до конца (первая снизу); выше вершины — у верхнего острова
    let at = list.findIndex((_, k) => R.f(k) < 1);
    if (at < 0) at = list.length - 1;
    // флажок рекорда (разбор 27.11.2026, второй список, п. 7): там, где кончается тусклое золото, — «рекорд N». Только когда
    // рекорд заметно выше нынешних трофеев (после сброса сезона, после поражений): рядом с меткой игрока он бы на неё налез
    let rk = -1;
    if (best - t >= 40) { rk = list.findIndex((_, k) => R.g(k) < 1); if (rk < 0) rk = list.length - 1; R.rec = best; }
    const extra = (k) => (k === at ? marker(R.f(k)) : '') + (k === rk ? recHtml(R.g(k), best) : '');
    const rows = list.map((n, k) => (n.k === 'isl' ? islHtml : tileHtml)(n, k, R, extra(k))).reverse().join('');
    return `<div class="rd">
      <div class="rd-head">
        <button class="rd-x" data-a="roadClose" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="rd-ttl"><h2>${$t('Путь наград')}</h2></div>
        <button class="rd-my" data-a="roadIsles" aria-label="${$t('Острова')} · ${$t('Твои трофеи: {0}', fmt(t))}">${IC('trophy')}<b>${fmt(t)}</b><i class="rd-my-dn" aria-hidden="true">${CHEV}</i></button>
        <span class="rd-wal" role="status" aria-live="polite"></span>
      </div>
      <div class="rd-scroll"><div class="rd-list">${rows}</div></div>
      <button class="rd-jump" data-a="roadJump" aria-label="${$t('К моему месту')}" hidden>${ARROW}</button>
      <div class="rd-dock">${dockHtml()}</div>
    </div>`;
  }

  // Прокрутка к метке игрока: чуть ниже середины — впереди видно, что ждёт. Награды ждут — так, чтобы ближайшая открытая
  // плитка была на экране вместе с меткой (разбор 27.11.2026, п. 2: сразу за новым островом его блок под меткой уводил
  // открытые плитки за край — 47 наград ждали, а на экране ни одной). Не помещаются обе (между ними блок острова, экран
  // низкий) — видна награда, если она в пределах экрана от метки: «Ты здесь» на картинке острова остаётся на виду, а к самой
  // метке ведёт кнопка «к моему месту»; награда дальше — экран у метки, как раньше (ждущие — на «Забрать всё»).
  // mine — только к метке (кнопка «к моему месту»: без поправки на награды, иначе метка могла остаться за краем)
  function toMe(smooth, mine = false) {
    const box = $('#overlay .rd-scroll'), me = box && $('.rd-me', box);
    if (!me) return;
    const L = $('.rd-list', box).getBoundingClientRect().top, H = box.clientHeight;
    const mr = me.getBoundingClientRect(), y = mr.top + mr.height / 2 - L;
    let top = y - H * 0.56, near = null, d = Infinity;
    for (const row of mine ? [] : box.querySelectorAll('.rd-t.ready')) {
      const b = row.getBoundingClientRect(), c = Math.abs(b.top + b.height / 2 - L - y);
      if (c < d) { d = c; near = { t: b.top - L, b: b.bottom - L }; }
    }
    if (near && near.b > top + H - 8) { // плитка ниже экрана — экран ниже
      const want = near.b - H + 8;
      if (want <= y - H * 0.14 || near.t - y <= H) top = want;
    } else if (near && near.t < top + 8) { // выше (после сброса сезона) — выше
      const want = near.t - 8;
      if (want >= y - H * 0.86 || y - near.b <= H) top = want;
    }
    top = Math.max(0, top);
    if (smooth && !fx.reduced) box.scrollTo({ top, behavior: 'smooth' }); else box.scrollTop = top;
  }

  // Шкала доливается с прошлого открытия (п. 5 — как дорожка «Новичка» и уровни пропуска сезона): заливка поднимается по
  // строкам снизу вверх, метка едет следом от прежнего места (из-за края экрана — снизу), огни плиток, открытых с тех пор,
  // зажигаются, когда до них дошла заливка. Разово, только transform и opacity; в лёгком режиме и «меньше движения» — сразу
  // как есть; вниз (после сброса сезона) не льётся. Прошлое — в localStorage (пропало — просто ничего не сыграет).
  const seenKey = () => `uwuRoadSeen:${S.me.id}`;
  function seenSwap(t, b) {
    let was = null;
    try { const v = JSON.parse(localStorage.getItem(seenKey()) || 'null'); if (v && Number.isFinite(v.t) && Number.isFinite(v.b)) was = v; } catch { /* без хранилища — без долива */ }
    try { localStorage.setItem(seenKey(), JSON.stringify({ t, b })); } catch { /* то же */ }
    return was;
  }
  function refill(seen) {
    const box = $('#overlay .rd-scroll'), me = box && $('.rd-me', box);
    if (!box) return 0;
    const list = nodes(), N = list.length, t = S.me.trophies, best = Math.max(S.me.road.best || 0, t);
    const rows = [...box.querySelectorAll('.rd-list > .rd-row')]; // сверху вниз: rows[j] — узел N − 1 − j
    const ch = [];
    rows.forEach((row, j) => {
      const k = N - 1 - j;
      const f0 = fill(list, k, seen.t), f1 = fill(list, k, t), g0 = fill(list, k, seen.b), g1 = fill(list, k, best);
      if (f1 > f0 + 1e-4 || g1 > g0 + 1e-4) ch.push({ row, k, f0, f1, g0, g1 });
    });
    if (!ch.length) return 0;
    ch.sort((a, b) => a.k - b.k);
    const D = Math.min(1100, 380 + ch.length * 70), step = D / ch.length;
    ch.forEach((c, i) => {
      const o = { duration: step, delay: i * step, easing: 'linear', fill: 'backwards' };
      if (c.f1 > c.f0) $('.rd-f', c.row)?.animate([{ transform: `scaleY(${c.f0})` }, { transform: `scaleY(${c.f1})` }], o);
      if (c.g1 > c.g0) $('.rd-g', c.row)?.animate([{ transform: `scaleY(${c.g0})` }, { transform: `scaleY(${c.g1})` }], o);
      const at = Number(c.row.dataset.at);
      if (c.row.classList.contains('rd-t') && at > seen.b && at <= best) {
        $('.rd-dot', c.row)?.animate([{ transform: 'scale(.5)', opacity: 0.4 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }],
          { duration: 420, delay: i * step + step / 2, easing: 'ease-out', fill: 'backwards' });
      }
    });
    if (me && t > seen.t) {
      const L = $('.rd-list', box).getBoundingClientRect().top;
      let ko = list.findIndex((_, k) => fill(list, k, seen.t) < 1);
      if (ko < 0) ko = N - 1;
      const row = rows[N - 1 - ko];
      if (row) {
        const rb = row.getBoundingClientRect(), mb = me.getBoundingClientRect();
        const yOld = Math.min(rb.top - L + rb.height * (1 - fill(list, ko, seen.t)), box.scrollTop + box.clientHeight + 40);
        const dy = yOld - (mb.top + mb.height / 2 - L);
        if (dy > 1) me.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: D, easing: 'cubic-bezier(.3,0,.25,1)', fill: 'backwards' });
      }
    }
    return D;
  }
  // Кнопка «к моему месту» — пока метка за краем экрана; стрелка — в её сторону. Наблюдатели видимости, не событие
  // прокрутки. Их два: первый — видна ли метка; второй смотрит область, продлённую вверх без конца, — метка вне её, только
  // когда она ниже экрана. Одним не обойтись: при прыжке через весь путь метка была за краем и осталась за краем —
  // наблюдатель молчит, и стрелка смотрела бы в прежнюю сторону.
  const unwatch = () => { io.forEach((o) => o.disconnect()); io = []; };
  function watch() {
    unwatch();
    const box = $('#overlay .rd-scroll'), me = box && $('.rd-me', box), btn = $('#overlay .rd-jump');
    if (!me || !btn || typeof IntersectionObserver !== 'function') return;
    const live = (fn) => ([e]) => { if (!btn.isConnected) { unwatch(); return; } fn(e); };
    io = [
      new IntersectionObserver(live((e) => { btn.hidden = e.isIntersecting; }), { root: box, threshold: 0 }),
      new IntersectionObserver(live((e) => { btn.classList.toggle('down', !e.isIntersecting); }), { root: box, rootMargin: '100000px 0px 0px 0px', threshold: 0 }),
    ];
    io.forEach((o) => o.observe(me));
  }

  // opts.top — вернуться на то же место (после выбора тянки, п. 8); opts.take — забрать плитки, открытые боем (п. 9)
  function open(opts = {}) {
    if (!on()) return false;
    const t = S.me.trophies, seen = seenSwap(t, Math.max(S.me.road.best || 0, t));
    openSheet(html());
    const sheet = $('#overlay .sheet'), wrap = sheet?.closest('.sheet-wrap');
    sheet?.classList.add('rd-sheet');
    wrap?.classList.add('rd-wrap');
    // Закрытие окна (closeSheet в app.js) оставляет на четверть секунды его копию-«призрак». У копии прокрутка дороги
    // сбрасывается — призрак показал бы путь с самого верха, а копировать пришлось бы две тысячи узлов. Метка «окно
    // уезжает само» копию отменяет; своё закрытие — close() ниже.
    if (wrap) wrap.dataset.swiped = '1';
    closing = false;
    const box = $('#overlay .rd-scroll');
    if (box && Number.isFinite(opts.top)) box.scrollTop = opts.top; else toMe(false);
    watch();
    const D = seen && !Number.isFinite(opts.top) && !still() ? refill(seen) : 0;
    // новый остров с прошлого открытия — сцена прибытия (после долива шкалы); «Забрать» из итога боя — после неё
    const isl = S.me.island?.index ?? 0, wasIsl = Number.isFinite(opts.top) ? null : islSwap(isl);
    const A = wasIsl !== null && isl > wasIsl && !still() ? 2100 : 0;
    if (A) setTimeout(arrive, D ? D + 150 : 200);
    if (opts.take && Number.isFinite(opts.take.at)) setTimeout(() => take(opts.take), (D ? D + 250 : 350) + A);
    // друзья на шкале: что в памяти — сразу, свежий список — когда придёт ответ (путь уже открыт); появляются разово, только
    // если их ещё не было на экране
    const had = frHave();
    if (had) frPaint(false);
    if (!frFresh()) frLoad().then((changed) => { if (changed) frPaint(!had && !still()); });
    return true;
  }
  // «ОК» и крестик: окно гаснет и чуть опускается, потом закрывается («Назад» Telegram закрывает сразу). Ролик острова,
  // который стоял в пути, возвращается на арену (fx.liveLoops)
  function close() {
    const wrap = $('#overlay .sheet-wrap.rd-wrap');
    unwatch();
    back = null;
    clearTimeout(walT);
    const done = () => { closeSheet(); fx.liveLoops?.(); };
    if (!wrap || fx.reduced) { done(); return; }
    if (closing) return;
    closing = true;
    showUnder(); // из-под окна должна показаться страница
    wrap.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(16px)' }], { duration: 170, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' })
      .finished.catch(() => {}).then(() => { closing = false; if (wrap.isConnected) done(); });
  }

  // После «забрать»: строки и полоса снизу меняются на месте — окно не пересобирается, прокрутка стоит
  function sync(fresh = []) {
    const root = $('#overlay .rd');
    if (!root || !on()) return;
    const m = S.me, R = { best: Math.max(m.road.best || 0, m.trophies), has: new Set(m.road.got || []) };
    const nx = nextAt(R.best);
    for (const row of root.querySelectorAll('.rd-t')) {
      const at = Number(row.dataset.at), st = stateOf(at, R);
      if (row.classList.contains(st)) continue;
      row.classList.remove('got', 'ready', 'lock');
      row.classList.add(st);
      // отклик на «забрать» — разовый: метку снимаем, чтобы он не повторился, когда строка вернётся на экран
      if (fresh.includes(at)) { row.classList.add('just'); setTimeout(() => row.classList.remove('just'), 700); }
      const mark = $('.rd-st', row);
      if (mark) mark.innerHTML = markOf(st, row.dataset.scene, at, st === 'lock' && at === nx);
    }
    const dock = $('.rd-dock', root);
    if (dock) dock.innerHTML = dockHtml();
  }

  // Друзья на шкале (27.11.2026, хозяин игры: «и давай на шкале отметки друзей добавим с автарками»): друг — жемчужина с его
  // авой на нити, там, где сейчас его трофеи (как метка игрока, только меньше). Ближе FR_GAP px друг к другу — одна отметка
  // с «+N» (ава того, у кого трофеев больше); метку игрока они не закрывают: встают вплотную над ней (у кого трофеев не
  // меньше) или под ней, дальше — по порядку, не налезая друг на друга. Нажатие — плашка рядом: ава, ник, трофеи; строка —
  // карточка друга, её закрытие возвращает в путь на то же место (как выбор тянки). Список — лёгкий запрос road/friends
  // (server/game/road.js roadFriends), в памяти модуля минуту: путь открывается сразу, отметки встают, когда пришёл ответ.
  // Строка шкалы с отметкой рисуется всегда (rd-frs, как строка с меткой игрока): у края строки отметку иначе срезало бы.
  // FR_ME — от середины метки игрока (52 px) до середины отметки (32 px): 26 + 16 + зазор 4; FR_ISL — от значка острова (38 px):
  // друг на пороге острова встаёт рядом со значком, а не на нём (лицо в золотом кольце значка читалось бы выбранной отметкой)
  const FR_TTL = 60e3, FR_GAP = 34, FR_ME = 46, FR_ISL = 38;
  let frs = null, frsAt = 0, frsFor = null, frSig = '', frsReq = null, frPiles = [], frOff = null, frBusy = false;
  const frHave = () => !!frs && frsFor === S.me?.id;
  const frFresh = () => frHave() && Date.now() - frsAt < FR_TTL;
  // ответ — «список изменился» (тогда отметки перерисовываются); старый сервер без запроса — тихо без отметок
  function frLoad() {
    if (!frsReq) {
      const id = S.me?.id;
      frsReq = api('road/friends', {}, { silent: true }).then((r) => {
        const list = (Array.isArray(r?.friends) ? r.friends : []).filter((f) => f && Number.isFinite(Number(f.id)) && Number.isFinite(Number(f.trophies)));
        const sig = `${id}:${JSON.stringify(list)}`, changed = sig !== frSig;
        frs = list; frsAt = Date.now(); frsFor = id; frSig = sig;
        return changed;
      }).catch(() => false).finally(() => { frsReq = null; });
    }
    return frsReq;
  }
  // где на шкале t трофеев: строка узла (первая снизу, залитая не до конца; выше вершины — верхний остров) и доля 0…1 снизу
  function spot(list, t) {
    let k = list.findIndex((_, i) => fill(list, i, t) < 1);
    if (k < 0) k = list.length - 1;
    return { k, y: fill(list, k, t) };
  }
  function frPaint(anim) {
    const lst = $('#overlay .rd-scroll .rd-list');
    if (!lst || !frHave()) return;
    frPopClose();
    lst.querySelectorAll('.rd-fr').forEach((e) => e.remove());
    lst.querySelectorAll('.rd-frs').forEach((e) => e.classList.remove('rd-frs'));
    frPiles = [];
    const list = nodes(), N = list.length, rows = [...lst.children];
    if (!frs.length || rows.length !== N) return;
    // одно чтение раскладки на всё: верх и высота строк (сверху вниз: rows[j] — узел N − 1 − j); p — px от верха дороги
    const geo = rows.map((r) => [r.offsetTop, r.offsetHeight]), y0 = geo[0][0], H = geo[N - 1][0] + geo[N - 1][1] - y0;
    const px = (t) => { const s = spot(list, t), g = geo[N - 1 - s.k]; return g[0] - y0 + (1 - s.y) * g[1]; };
    const mt = Number(S.me.trophies) || 0, pm = px(mt), piles = [];
    const isl = list.filter((n) => n.k === 'isl').map((n) => ({ at: n.at, p: px(n.at) }));
    // кучки — от метки игрока наружу (dir −1 — вверх, 1 — вниз): кучка стоит посередине своих, но не ближе FR_ME к метке
    // игрока и FR_GAP к предыдущей кучке; друг присоединяется к кучке, если до её места меньше FR_GAP. Попала на значок
    // острова — встаёт рядом: выше, если у её друзей трофеев не меньше порога, иначе ниже (если там не занято — дальше от
    // метки игрока)
    const pack = (arr, dir) => {
      arr.sort((a, b) => (a.p - b.p) * dir);
      let lim = pm + FR_ME * dir, cur = null;
      const raw = (c) => { const mean = c.m.reduce((s, x) => s + x.p, 0) / c.m.length; return dir < 0 ? Math.min(mean, lim) : Math.max(mean, lim); };
      const done = (c) => {
        const t = c.m.reduce((s, x) => s + x.t, 0) / c.m.length;
        for (const q of isl) {
          if (Math.abs(c.pos - q.p) >= FR_ISL) continue;
          const a = q.p + FR_ISL * (t >= q.at ? -1 : 1);
          c.pos = (a - lim) * dir >= 0 ? a : q.p + FR_ISL * dir;
        }
        c.dn = dir > 0;
        piles.push(c);
        lim = c.pos + FR_GAP * dir;
      };
      for (const x of arr) {
        if (cur && Math.abs(x.p - cur.pos) < FR_GAP) { cur.m.push(x); cur.pos = raw(cur); continue; }
        if (cur) done(cur);
        cur = { m: [x] };
        cur.pos = raw(cur);
      }
      if (cur) done(cur);
    };
    const up = [], dn = [];
    for (const f of frs) { const t = Math.max(0, Number(f.trophies) || 0); (t >= mt ? up : dn).push({ f, t, p: px(t) }); }
    pack(up, -1);
    pack(dn, 1);
    piles.forEach((c, i) => {
      const pos = Math.min(Math.max(c.pos, 17), H - 17);
      let j = geo.findIndex((g) => pos < g[0] - y0 + g[1]);
      if (j < 0) j = N - 1;
      const y = 1 - (pos - (geo[j][0] - y0)) / geo[j][1], rail = $('.rd-rail', rows[j]);
      if (!rail) return;
      const m = c.m.map((x) => x.f).sort((a, b) => b.trophies - a.trophies), f = m[0];
      frPiles[i] = m;
      const label = m.length > 1 ? $t('Друзья: {0}', m.map((x) => esc(x.nick)).join(', ')) : $t('Друг {0}, трофеи: {1}', esc(f.nick), fmt(f.trophies));
      // «+N» — со стороны, дальней от метки игрока (dn — кучка ниже неё)
      rail.insertAdjacentHTML('beforeend', `<button class="rd-fr${c.dn ? ' dn' : ''}${anim ? ' in' : ''}" data-a="roadFr" data-i="${i}" style="--y:${y.toFixed(4)}${anim ? `;--d:${Math.min(i, 8) * 40}ms` : ''}" aria-label="${label}"><span class="rd-fr-a">${playerAva(f)}</span>${m.length > 1 ? `<b class="rd-fr-n">+${m.length - 1}</b>` : ''}</button>`);
      if (rows[j].classList.contains('rd-t')) rows[j].classList.add('rd-frs');
    });
  }
  // плашка друзей отметки: справа от неё, по её середине; второе нажатие по отметке и нажатие мимо закрывают (само нажатие
  // мимо делает своё — «Забрать» под плашкой сработает)
  const CHEV_R = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M9.5 6.5 15 12l-5.5 5.5"/></svg>';
  function frPop(i, el) {
    const same = $('#overlay .rd-frp')?.dataset.i === String(i);
    frPopClose();
    const m = frPiles[i], rail = el?.closest('.rd-rail');
    if (same || !m || !rail) return;
    rail.insertAdjacentHTML('beforeend', `<div class="rd-frp" data-i="${i}" style="--y:${el.style.getPropertyValue('--y')}" role="dialog" aria-label="${$t('Друзья')}">${m.map((f) => `<button class="rd-frp-r" data-a="roadFrOpen" data-id="${Number(f.id)}"><span class="rd-frp-a">${playerAva(f)}</span><span class="rd-frp-t"><b${f.nickColor ? ' class="nick-color"' : ''}>${esc(f.nick)}</b><small>${IC('trophy')}${fmt(f.trophies)}</small></span><i class="rd-frp-go" aria-hidden="true">${CHEV_R}</i></button>`).join('')}</div>`);
    el.classList.add('on');
    frOff = (e) => { if (!e.target.closest?.('.rd-frp, .rd-fr')) frPopClose(); };
    $('#overlay .rd')?.addEventListener('pointerdown', frOff, true);
    haptic('soft');
  }
  function frPopClose() {
    $('#overlay .rd-frp')?.remove();
    $('#overlay .rd-fr.on')?.classList.remove('on');
    if (frOff) { $('#overlay .rd')?.removeEventListener('pointerdown', frOff, true); frOff = null; }
  }
  // карточка друга поверх пути — путь ждёт под ней (keepSheet); её закрытие (крестик, смахивание, «Назад», нажатие мимо) —
  // обратно в путь как был (dismiss → sheetBack)
  async function frCard(id, el) {
    if (frBusy || !Number.isFinite(id)) return;
    frBusy = true;
    el?.classList.add('wait');
    const box = $('#overlay .rd-scroll');
    back = { top: box ? box.scrollTop : null };
    keepSheet?.(true);
    try { await openPlayer(id); } catch { back = null; frPopClose(); return; } finally { frBusy = false; keepSheet?.(false); }
    if (!back) return; // путь закрыли, пока шёл запрос
    markSheet();
    frPopClose(); // плашка друзей гаснет под въезжающей карточкой — путь вернётся без неё
  }

  // страница под окном (метка на кнопке «Карта», кошелёк) — тихо, по свежему профилю
  const under = () => { try { render(false, true); } catch { /* страница перерисуется при закрытии окна */ } };

  // Кошелёк под шапкой (п. 6): у одиночной награды нет плашки внизу (закрывала следующую «Забрать» на 3,4 с) — значки
  // летят из рамки в кошелёк, число в нём докручивается барабанами; после нескольких «Забрать» подряд он не мигает, а
  // прячется через пару секунд после последнего. Осколки на выбор не летят — сразу выбор тянки.
  const WAL = {
    iskry: { ic: () => ICON.spark, have: () => S.me.iskry, sound: 'coin' },
    ticketsStd: { ic: () => ICON.ticketStd, have: () => S.me.tickets?.std, sound: 'ticket' },
    ticketsVerse: { ic: () => ICON.ticket, have: () => S.me.tickets?.verse, sound: 'ticket' },
    essence: { ic: () => ICON.essence, have: () => S.me.essence, sound: 'coin' },
  };
  const walKind = (r) => Object.keys(WAL).find((k) => r?.[k]);
  function wallet(kind, from, r, rect) {
    const el = $('#overlay .rd-wal'), w = WAL[kind];
    if (!el || !w) return;
    const to = Number(w.have()) || 0, ic = w.ic();
    el.innerHTML = `<i aria-hidden="true">${ic}</i><b class="num">${fmt(from)}</b><span class="rd-sr">${esc(rewardSummary(r))}</span>`;
    el.classList.add('on');
    const num = $('.num', el);
    if (still() || !rect) num.textContent = fmt(to);
    else { fx.flyTo(rect, $('i', el), ic, Math.min(8, 3 + Math.round((Number(r[kind]) || 0) / (kind === 'iskry' ? 500 : 2))), w.sound); fx.rollNumber(num, to, { from, delay: 560 }); }
    clearTimeout(walT);
    walT = setTimeout(() => { if (el.isConnected) el.classList.remove('on'); }, still() ? 1600 : 2400);
  }

  // Нажатие по закрытой плитке (п. 9): «ещё N» на миг встаёт на место замка (у «следующей» оно уже стоит — подпрыгивает)
  function hint(row, at) {
    const st = $('.rd-st', row);
    if (!st) return;
    if (!row.classList.contains('next')) {
      st.innerHTML = nxHtml(at);
      clearTimeout(row._hintT);
      row._hintT = setTimeout(() => { if (row.classList.contains('lock') && !row.classList.contains('next')) st.innerHTML = markOf('lock', row.dataset.scene, at, false); }, 2400);
    }
    row.classList.remove('hint');
    void row.offsetWidth;
    row.classList.add('hint');
  }

  // Награды пути на выбор (п. 8): сначала свои (источник road-<трофеи>), после последней — обратно в путь на то же место;
  // крестик окна выбора тоже возвращает в путь (dismiss), а невыбранное ждёт на арене, как раньше. Окно выбора, открытое
  // из пути, помечено data-road: только его выбор возвращает сюда.
  // С 28.11.2026 путь на это время не закрывается, а ждёт под окном выбора и карточкой друга (keepSheet — sheetKeep в app.js,
  // хозяин игры: «сделай более плавный не резкий переход с мягкой анимацией»): окно въезжает поверх пути, а уезжая, открывает
  // его как был (sheetBack) — без пересборки, вспышки арены и догрузки картинок. Пересборка (open с прежней прокруткой) —
  // только если путь под окном не дождался.
  const roadFirst = (c) => String(c?.source || '').startsWith('road-');
  const markSheet = () => { const sh = $('#overlay .sheet'); if (sh) sh.dataset.road = '1'; };
  const fromRoad = () => !!back && $('#overlay .sheet')?.dataset.road === '1';
  const backToRoad = (top) => { if (!sheetBack?.()) open({ top }); };
  function choose() {
    const box = $('#overlay .rd-scroll');
    back = { top: box ? box.scrollTop : null };
    keepSheet?.(true);
    openClaims(roadFirst);
    keepSheet?.(false);
    markSheet();
  }
  function afterPick() {
    if (!fromRoad()) { back = null; return false; }
    if (S.me.claims?.some(roadFirst)) { openClaims(roadFirst); markSheet(); return true; }
    const top = back.top;
    back = null;
    backToRoad(top);
    return true;
  }
  function dismiss() {
    if (!fromRoad()) return false;
    const top = back.top;
    back = null;
    backToRoad(top);
    return true;
  }

  async function claim(d, el) {
    const at = Number(d.at), row = el.closest('.rd-t');
    if (!row || busy || !on()) return;
    if (row.classList.contains('got')) return;
    if (row.classList.contains('lock')) { hint(row, at); haptic('soft'); return; }
    busy = true;
    try {
      const reward = tiles().find((t) => t.at === at)?.reward || {};
      const rect = ($('.rd-rw', row) || el).getBoundingClientRect();
      const kind = walKind(reward), from = kind ? Number(WAL[kind].have()) || 0 : 0;
      const r = await api('road/claim', { at });
      if (fx.reduced) haptic('medium'); // иначе вибрирует сам claimBurst — дважды подряд было лишним
      sync([at]);
      fx.claimBurst(rect, '#ffe08a');
      if (kind) wallet(kind, from, r, rect);
      under();
      if (r.picks?.length) choose();
    } finally { busy = false; }
  }

  // «Забрать всё» — окно-итог поверх пути (п. 7: раньше — строка в плашке на 3,4 с, хотя это самый крупный разовый приз
  // в игре): что пришло — плитками, числа докручиваются барабанами; награды на выбор — кнопкой «Выбрать тянок», после
  // выбора — обратно в путь. Разово, без вечных анимаций; путь под окном уже обновлён.
  async function claimAll() {
    if (busy || !ready()) return;
    busy = true;
    try {
      const r = await api('road/claim', { all: true });
      haptic('heavy');
      sync(r.ats || []);
      under();
      summary(r);
    } finally { busy = false; }
  }
  function summary(r) {
    const root = $('#overlay .rd');
    if (!root) return;
    const picks = r.picks || [], cells = [];
    const add = (reward, v, x, t) => { const b = rewardBadges(reward)[0]; cells.push({ ic: b.ic, v, x, t: t || b.t, rc: b.rc }); };
    if (r.iskry) add({ iskry: r.iskry }, r.iskry, false);
    if (r.ticketsStd) add({ ticketsStd: r.ticketsStd }, r.ticketsStd, true);
    if (r.ticketsVerse) add({ ticketsVerse: r.ticketsVerse }, r.ticketsVerse, true, $t('крутки баннера'));
    if (r.essence) add({ essence: r.essence }, r.essence, false);
    for (const q of ['epic', 'legendary', 'mythic']) {
      const n = picks.filter((c) => c.rarity === q && !c.full).reduce((s, c) => s + (c.count || 1), 0);
      if (n) add({ pick: { rarity: q, count: n } }, n, true);
    }
    root.querySelector('.rd-sum')?.remove();
    root.insertAdjacentHTML('beforeend', `<div class="rd-sum">
      <i class="rd-sum-bg" data-a="roadSumOk" aria-hidden="true"></i>
      <div class="rd-sum-box" role="dialog" aria-label="${$t('Наград забрано: {0}', r.count)}">
        <h3>${$t('Наград забрано: {0}', r.count)}</h3>
        <div class="rd-sum-g">${cells.map((c, i) => `<div class="rd-sum-t${c.rc ? ' rar' : ''}" style="--k:${i}${c.rc ? `;--rc:${c.rc}` : ''}"><i>${c.ic}</i><b>${c.x ? '<span>×</span>' : ''}<span class="v">${still() ? fmt(c.v) : '0'}</span></b><small>${c.t}</small></div>`).join('')}</div>
        ${picks.length ? `<button class="btn gold" data-a="roadSumOk" data-go="1">${$t('Выбрать тянок · {0}', picks.length)}</button>` : `<button class="btn primary" data-a="roadSumOk">${$t('Продолжить')}</button>`}
      </div>
    </div>`);
    const box = $('.rd-sum-box', root);
    if (!still()) {
      [...root.querySelectorAll('.rd-sum-t .v')].forEach((v, i) => fx.rollNumber(v, cells[i].v, { from: 0, delay: 260 + i * 90 }));
      setTimeout(() => box?.isConnected && fx.claimBurst(box.getBoundingClientRect(), '#ffe08a'), 120);
    }
    sfx?.('reward');
    $('button', box)?.focus({ preventScroll: true });
  }
  function sumClose(go) {
    const s = $('#overlay .rd-sum');
    const next = () => { s?.remove(); if (go && S.me.claims?.some(roadFirst)) choose(); };
    if (!s || still()) { next(); return; }
    s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}).then(next);
  }

  // Список островов (второй список, п. 4): нажатие по трофеям в шапке — 13 строк: значок пути, номер и название, порог,
  // «собрано N из M» по плиткам острова, «ждут N» золотом, замок у недостигнутых; нажатие по строке — путь едет к острову.
  // Слой поверх пути, как окно-итог; закрывается нажатием мимо и крестиком.
  function isles() {
    const root = $('#overlay .rd');
    if (!root) return;
    const m = S.me, best = Math.max(m.road.best || 0, m.trophies), has = new Set(m.road.got || []), cur = m.island.index;
    const rows = S.roster.islands.map((x, i, all) => {
      // плитки острова — между его порогом и порогом следующего (номера острова у плитки в справочнике клиента нет)
      const upTo = all[i + 1]?.from ?? Infinity;
      const list = tiles().filter((t) => t.at > x.from && t.at < upTo);
      const got = list.filter((t) => has.has(t.at)).length, wait = list.filter((t) => !has.has(t.at) && t.at <= best).length;
      const open = best >= x.from;
      const st = !list.length ? '' : got === list.length ? `<span class="rd-il-ok">${CHECK}${$t('собрано')}</span>` : `<span class="rd-il-n">${$t('{0} из {1}', got, list.length)}</span>`;
      return `<button class="rd-il${i === cur ? ' cur' : ''}${open ? '' : ' lock'}" data-a="roadIsle" data-i="${i}">
        <i class="rd-il-ic" style="--i:${i}"></i>
        <span class="rd-il-t"><b>${esc(x.name)}</b><small>${IC('trophy')}${fmt(x.from)}</small></span>
        <span class="rd-il-s">${wait ? `<em class="rd-il-w">${$t('ждут {0}', wait)}</em>` : ''}${open ? st : imgLock('rd-il-lk', fx.islandScene(i).id)}</span>
      </button>`;
    }).join('');
    root.querySelector('.rd-isles')?.remove();
    root.insertAdjacentHTML('beforeend', `<div class="rd-isles">
      <i class="rd-sum-bg" data-a="roadIslesClose" aria-hidden="true"></i>
      <div class="rd-il-box" role="dialog" aria-label="${$t('Острова')}">
        <div class="rd-il-head"><h3>${$t('Острова')}</h3><button class="rd-x" data-a="roadIslesClose" aria-label="${$t('Закрыть')}">${ICON.close}</button></div>
        <div class="rd-il-list">${rows}</div>
      </div>
    </div>`);
    // список сразу у текущего острова
    const c = root.querySelector('.rd-il.cur'), lst = root.querySelector('.rd-il-list');
    if (c && lst) lst.scrollTop = Math.max(0, c.offsetTop - lst.clientHeight / 2 + c.offsetHeight / 2);
    haptic('soft');
  }
  function islesClose() {
    const s = $('#overlay .rd-isles');
    if (!s) return;
    if (still()) { s.remove(); return; }
    s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}).then(() => s.remove());
  }
  function isleGo(i) {
    islesClose();
    const box = $('#overlay .rd-scroll'), row = box && $(`.rd-isl[data-at="${S.roster.islands[i]?.from}"]`, box);
    if (!row) return;
    const top = Math.max(0, row.offsetTop - 8);
    if (still()) box.scrollTop = top; else box.scrollTo({ top, behavior: 'smooth' });
  }

  // Прибытие на остров (второй список, п. 6): первое открытие пути после нового острова — его блок «открывается»: серая копия
  // картинки гаснет (остров наливается цветом), замок острова падает, лента «Ты здесь» опускается сверху, вспышка. Разово,
  // только transform и opacity; в лёгком режиме и «меньше движения» — сразу как есть. Прошлый остров — в localStorage.
  const islKey = () => `uwuRoadIsl:${S.me.id}`;
  function islSwap(i) {
    let was = null;
    try { const v = Number(localStorage.getItem(islKey())); if (localStorage.getItem(islKey()) !== null && Number.isFinite(v)) was = v; } catch { /* без хранилища — без сцены */ }
    try { localStorage.setItem(islKey(), String(i)); } catch { /* то же */ }
    return was;
  }
  function arrive() {
    const row = $('#overlay .rd-isl.cur'), pic = row && $('.rd-pic', row), img = pic && $(':scope > img', pic);
    if (!img) return;
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const id = row.dataset.scene;
    const grey = img.cloneNode(false);
    grey.removeAttribute('data-loop');
    grey.className = 'rd-arr-grey';
    pic.insertAdjacentHTML('beforeend', imgLock('rd-arr-lock', id));
    pic.append(grey);
    const lock = $('.rd-arr-lock', pic), tag = $('.rd-tag', pic);
    setTimeout(() => {
      if (!pic.isConnected) return;
      grey.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, delay: 250, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {}).then(() => grey.remove());
      lock?.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-6px) rotate(-8deg)', opacity: 1, offset: 0.25 }, { transform: 'translateY(70px) rotate(24deg)', opacity: 0 }],
        { duration: 650, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' }).finished.catch(() => {}).then(() => lock.remove());
      tag?.animate([{ transform: 'translateX(-50%) translateY(-18px)', opacity: 0 }, { transform: 'translateX(-50%)', opacity: 1 }], { duration: 420, delay: 900, easing: 'cubic-bezier(.2,.8,.3,1.2)', fill: 'backwards' });
      setTimeout(() => { if (pic.isConnected) { fx.claimBurst(pic.getBoundingClientRect(), '#ffe08a'); haptic('medium'); } }, 700);
    }, 450);
  }

  // «Забрать» в итоге боя (п. 9: раньше только открывало путь, и забирать надо было ещё раз): путь открывается, доливается
  // и сам забирает плитки, которые открыл этот бой (n штук до at включительно), по одной — каждая со своим откликом
  async function take({ at, n }) {
    const list = tiles().filter((x) => x.at <= at).slice(-Math.max(1, n || 1)).map((x) => x.at);
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    for (const a of list) {
      const row = $(`#overlay .rd-t.ready[data-at="${a}"]`);
      if (!row) continue;
      row.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
      await wait(still() ? 0 : 420);
      if (!row.isConnected) return;
      await claim({ at: a }, $('.rd-tile', row));
      if (back) return; // открылся выбор тянки
      await wait(still() ? 0 : 380);
    }
  }

  // Строка в итоге боя: этим боем открылась плитка (r.road с сервера: n — сколько, at и reward — верхняя)
  function resultRow(r) {
    if (!r?.road || !on()) return '';
    const b = rewardBadges(r.road.reward || {})[0];
    return `<button class="rd-res" data-a="roadResult" data-at="${Number(r.road.at) || 0}" data-n="${Number(r.road.n) || 1}"><i class="rd-res-ic">${b.ic}</i><span class="grow"><small>${r.road.n > 1 ? $t('На пути наград открыто: {0}', r.road.n) : $t('На пути наград — новая награда')}</small><b>${esc(rewardSummary(r.road.reward || {}))}</b></span><span class="btn gold">${$t('Забрать')}</span></button>`;
  }

  // Метка на кнопке «Карта» арены: сколько наград ждут
  // Число выросло с прошлого показа (бой открыл плитку) — метка один раз подпрыгивает и вспыхивает (второй список, п. 8;
  // .rd-badge.up в ROAD27). Прошлое — в памяти модуля: первый показ после запуска игры молчит
  // shown — арена сейчас на виду (app.js: не под боем): перерисовка страницы под итогом боя «съедала» прыжок, и игрок его не видел
  // Не на виду — прыжок откладывается (data-up), его делает badgeShow, когда арена открылась: после «На арену» страница не
  // перерисовывается, под итогом боя стоит метка, нарисованная, пока поверх было окно
  // Прыжок живёт полсекунды (bumpAt): после «На арену» страница перерисовывается дважды подряд, и вторая перерисовка
  // снимала класс через 22 мс — прыжка не было видно
  let badgeSeen = null, bumpAt = -1e9;
  const badge = (shown = true) => {
    const n = ready(), grew = badgeSeen !== null && n > badgeSeen;
    if (shown) { if (grew) bumpAt = performance.now(); badgeSeen = n; }
    const up = shown && performance.now() - bumpAt < 500;
    return n ? `<i class="rd-badge${up ? ' up' : ''}"${grew && !shown ? ' data-up="1"' : ''} aria-label="${$t('Наград ждут: {0}', n)}">${n}</i>` : '';
  };
  function badgeShow() {
    const b = document.querySelector('.isl-map .rd-badge[data-up]');
    if (!b) return;
    b.removeAttribute('data-up');
    badgeSeen = ready();
    bumpAt = performance.now();
    b.classList.remove('up');
    void b.offsetWidth;
    b.classList.add('up');
  }

  const handlers = {
    roadOpen: () => { if (open()) haptic('soft'); },
    roadClaim: (d, el) => claim(d, el),
    roadClaimAll: (d, el) => claimAll(d, el),
    roadJump: () => { toMe(true, true); haptic('soft'); },
    roadClose: () => close(),
    // из итога боя: бой закрывается, путь открывается на месте игрока и забирает то, что открыл бой
    roadResult: (d) => { leaveBattle(); open({ take: { at: Number(d.at), n: Number(d.n) || 1 } }); },
    // окно-итог «Забрать всё»: «Выбрать тянок» (go) — к выбору, «Продолжить» и нажатие мимо окна — обратно в путь
    roadSumOk: (d) => sumClose(d.go === '1'),
    // список островов: нажатие по трофеям в шапке, строка — к острову, мимо и крестик — закрыть
    roadIsles: () => isles(),
    roadIsle: (d) => isleGo(Number(d.i)),
    roadIslesClose: () => islesClose(),
    // друзья на шкале: отметка — плашка с друзьями (второе нажатие — закрыть), строка плашки — карточка друга
    roadFr: (d, el) => frPop(Number(d.i), el),
    roadFrOpen: (d, el) => frCard(Number(d.id), el),
  };

  // afterPick и dismiss зовёт app.js (claimPick, dismissSheet): выбор тянки, открытый из пути, возвращает в путь
  return { on, open, ready, badge, badgeShow, resultRow, handlers, afterPick, dismiss };
}
