// Бездна (03.12.2026, хозяин игры: «есть идея сделать как в геншине бездну…», «да делай и оформление сделай в стиле испытаний
// тогда»). Вместо Испытаний: 4 этажа по 3 зала, в зале 3 звезды — победа; победа не дольше N своих ходов; упало не больше
// одной твоей тянки. Неделя — с пятницы 00:00 МСК (вместе со сменой баннера), потом звёзды обнуляются, залы и соперницы новые. На III и IV этажах
// у соперниц по два кокблока — приёма главаря (капитана отряда или злодея зала); на IV у каждого зала две половины, и тянка
// бьётся только в одной из них. Сервер — server/game/abyss.js: лист — api('abyss') (abyssView), бой — api('abyss/start',
// { room, half, slot }), итог — r.abyss (finishAbyss); у боя — b.abyss (meta.abyss) и st.abyss (состояние приёмов).
// Лист — в рисовке листа Испытаний (классы qt-*), своё — ab-* (блок ABYSS03 в конце skin.css). В листе и в бою — только что
// делает приём, без подсказок «что брать» (правило хозяина игры для режимов выбора).
// Обработчики — с приставкой abyss, свои поля общего состояния — с приставкой ab (abV, abF, abRoom, abHalf, abSlot, abLast, abRes, abFirst).
// Забег по этажу (05.12.2026, разбор тестера, пункт 9; сервер — ABYSS.run и runAfter в game/abyss.js): первый бой этажа
// закрепляет команду, Харизма и павшие переходят из зала в зал; в листе — «Команда забега» с Харизмой каждой, взятые дары и
// «Начать этаж заново», в итоге — куда забег дальше; у IV этажа у каждой половины свой забег. Дар Бездны (картинками) выбирают
// сразу в итоге победы, не выбрал — в листе (05.12.2026, хозяин игры: «нарисуй картинки для даров и сделай сразу после победы
// их выбор»; giftCards, gotGift, блок ABYSS08 в конце skin.css).
import { $t, locale } from '/i18n.js';

const ROMAN = ['I', 'II', 'III', 'IV'];
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra}>${d}</svg>`;
// Значки приёмов главаря — рисунки в рисовке набора значков игры (04.12.2026, разбор Бездны «как опытный дизайнер»: прежние
// значки одной краской были мельче и грубее остальных; Nano Banana Pro, два листа 4×3 на зелёном — tools/prompts/abyss-art.md,
// нарезка — cut_ui.py sheet). Тёмные по цвету Бездны (индиго, золото, малиновый), поэтому лежат в светлом сиреневом
// медальоне (.ab-ci): без него рука, топор и крестовина терялись на тёмном листе. Перерисовал — подними CB_V
const CB_V = 1;
const cbIc = (k, cls = '') => `<i class="ab-ci${cls ? ` ${cls}` : ''}" aria-hidden="true"><img src="/visuals/icons/cb-${k}.webp?v=${CB_V}" alt="" width="160" height="160" decoding="async"></i>`;
// барьер на карте — число 11 px: туда рисунок не влезает, остаётся значок одной краской
const BARRIER_IC = svg('<path d="M12 2.2l8.5 4.9v9.8L12 21.8l-8.5-4.9V7.1z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M12 6.5l4.8 2.8v5.4L12 17.5l-4.8-2.8V9.3z" fill="currentColor" opacity=".55"/>');
// шапка листа — бездна выбранного этажа, как на плитке: I–II — остров с провалом, III–IV — тот же провал изнутри (кадры шире тех же
// картинок, tools/prompts/abyss-art.md). Обе грузятся с открытием листа: смена этажа — без мигания
const HERO_V = { isle: 1, pit: 2 }; // картинка шапки — только здесь (img .ab-art-im; фоном .ab-art её с 04.12.2026 нет): перерисовал — подними номер
const HERO_SRC = ['isle', 'pit'].map((n) => `/visuals/abyss-hero-${n}.webp?v=${HERO_V[n]}`);
// живая шапка (04.12.2026, разбор Бездны, пункт 15 — Kling 4.0, сборка tools/motion-raw.py; tools/prompts/abyss-art.md): ролик
// поверх той же картинки — fx.liveLoops ставит его за картинкой, когда она на экране; в лёгком режиме, при «меньше движения»
// и экономии трафика — только картинка. Пересобрал ролик — подними его номер; перерисовал картинку — пересобери ролик
const HERO_LOOP_V = { isle: 1, pit: 1 };
const heroImg = (deep) => {
  const n = deep ? 'pit' : 'isle';
  return `<img class="ab-art-im" src="${HERO_SRC[deep ? 1 : 0]}" alt="" width="1200" height="600" decoding="async" data-loop="/visuals/abyss-hero-${n}.mp4?v=${HERO_LOOP_V[n]}" data-loop-class="ab-art-v">`;
};
// итог победы — та же проводница, что на общей картинке победы, но ночью на краю Бездны (тем же образцом, без праздника);
// поражение — общее: оно и так ночное. Живого ролика у этой картинки нет
const WIN_ART = '/visuals/abyss-victory.webp?v=1';
const STAR = svg('<path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="currentColor"/>');
const CHEV_R = svg('<path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M9.5 6.5 15 12l-5.5 5.5"/>');
// итог боя: условие звезды не выполнено (пара к галочке CHECK_SVG2)
// пламя — плашка накала в полосе боя (05.12.2026)
const FLAME = svg('<path d="M12 2.2c.9 3.8 5.2 5.9 5.2 11a5.2 5.2 0 0 1-10.4 0c0-2.6 1.4-4.3 2.9-5.6.2 2 1 3.1 2.3 3.5-.5-3.1-.4-6 0-8.9z" fill="currentColor"/>');
const CROSS = svg('<path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" d="M7.5 7.5l9 9m0-9-9 9"/>');
const DAY = 864e5;
// «крадёт навыки у …» (06.12.2026): имя в родительном падеже — склоняется последнее слово на -а / -я (Нобара → Нобары, Рукия →
// Рукии, Аска → Аски), остальные не склоняются (Маки, Нами, Робин); английской игре — как есть
const genOf = (name) => (locale() !== 'ru-RU' ? name : name.replace(/[А-Яа-яЁё]+$/, (w) => (w.length < 2 ? w : w.endsWith('а') ? w.slice(0, -1) + ('гкхжшщч'.includes(w.at(-2)) ? 'и' : 'ы') : w.endsWith('я') ? w.slice(0, -1) + 'и' : w)));
// «Годжо, Маки и Нобары» / “Gojo, Maki, and Nobara”
const andList = (xs) => { try { return new Intl.ListFormat(locale(), { type: 'conjunction' }).format(xs); } catch { return xs.join(', '); } };
// печать этажа коротко: что меняется и для кого (у листа Испытаний — «и босса», здесь соперницы бывают отрядом)
const SEAL_SHORT = {
  crit: (r) => [$t('Шанс крита +{0}%', Math.round((r.bonus || 0) * 100)), $t('для обеих сторон')],
  energy: () => [$t('+1 Вдохновение в ход'), $t('для обеих сторон')],
  heal2: () => [$t('Лечение Муз ×2'), $t('для обеих сторон')],
  skillCost: () => [$t('Цена навыков +1 Вдохн.'), $t('только для твоей команды')],
  only: (r) => [r.text, $t('в твоей команде')],
  noMythic: (r) => [r.text, $t('в твоей команде')],
};
const SEAL_TONE = { crit: 'both', energy: 'both', heal2: 'both', skillCost: 'bad', only: 'bad', noMythic: 'bad' };
// сундук этажа (04.12.2026, хозяин игры: «и сундук этажа анимации открытия нету»): открывается сценой сундука дня (fx.chestOpen)
// со своей парой картинок — сундук Бездны (хозяин игры выбрал «цепи с замком»): тёмные доски в золотых оковках, крест-накрест
// золотые цепи и висячий замок, у открытого цепи висят; в строке сундука на листе этажа — он же значком icons/chest-abyss.webp
// (Nano Banana Pro, tools/prompts/abyss-art.md); перерисовал — подними CHEST_V и пересобери значок
const CHEST_V = 2;
const CHEST_SRC = ['abyss-chest', 'abyss-chest-open'].map((n) => `/visuals/${n}.webp?v=${CHEST_V}`);
const CHEST_ART = `<span class="reward-art chest" aria-hidden="true"><img class="reward-closed" src="${CHEST_SRC[0]}" alt="" width="512" height="512"><img class="reward-open" src="${CHEST_SRC[1]}" alt="" width="512" height="512"></span>`;
const bits = (m) => ((m || 0) & 1) + (((m || 0) >> 1) & 1) + (((m || 0) >> 2) & 1);
const fits = (seal, id, S) => (seal?.kind === 'only' ? S.CARDS[id]?.style === seal.style : seal?.kind === 'noMythic' ? S.CARDS[id]?.rarity !== 'mythic' : true);
const restricts = (seal) => seal?.kind === 'only' || seal?.kind === 'noMythic';
// печать «only» — в команде не меньше min тянок стиля (с 05.12.2026 — 2 из 5, остальные любые), без min — все пять; «Без Mythic» —
// все пять. Как sealOk на сервере (game/abyss.js)
const sealMin = (seal) => Math.min(5, seal?.min ?? 5);
const sealOk = (seal, ids, S) => (seal?.kind === 'only' ? ids.filter((id) => fits(seal, id, S)).length >= sealMin(seal) : ids.every((id) => fits(seal, id, S)));
// забег этажа: F.runs — по забегу на половину (у I–III один) или null: команда (ids, captain), Харизма каждой (hp — доля,
// 0 — пала), зал (room), взятые дары (gifts), дары на выбор (offer — пока не выбран, в бой нельзя), повторы зала (tries)
const runAt = (F, h = 0) => F?.runs?.[(F.runs?.length || 1) > 1 ? h : 0] || null;
const roomK = (n) => ((n - 1) % 3) + 1; // номер зала на этаже
// Дары Бездны — свои картинки (05.12.2026, хозяин игры: «нарисуй картинки для даров»; Nano Banana Pro, tools/prompts/abyss-art.md,
// «Дары Бездны»): icons/gift-<id>.webp, 192×192, в медальоне .ab-ga — рисунки тёмные, на тёмном листе без медальона терялись бы
// (как значки приёмов). Перерисовал — подними GIFT_V; новый дар без картинки — молния (ICON.bolt), пока её не нарисуют
const GIFT_V = 1;
const GIFT_ART = ['charm', 'crit', 'shield', 'energy', 'heal', 'revive'];
const giftSrc = (id) => `/visuals/icons/gift-${id}.webp?v=${GIFT_V}`;

export function createAbyss(ctx) {
  const { S, api, esc, fmt, pl, IC, ICON, avatarHtml, cardHtml, openSheet, closeSheet, render, openBattle, toast, rewardToast, haptic,
    hasSlots, mainSlot, slotName, buildFor, teamPowerOf, styleBeater, STYLE_MANY, VICON, BOSS_CROWN, ABL_CHEV, CHECK_SVG2, STEP_LOCK,
    HS_ARROWS, hsRestore, fmtLeft, now, rewardBadges, sfx, closeBattle, tut, fx, resultHero, RWS } = ctx;
  const $ = (q, el = document) => el.querySelector(q);
  // картинки сундука этажа — с началом боя, пока сундук не взят: к концу боя сцене не ждать сети
  let chestReady = null;
  const chestWarm = () => (chestReady ||= Promise.all(CHEST_SRC.map((src) => {
    const im = new Image();
    im.src = src;
    return (im.decode ? im.decode() : Promise.resolve()).catch(() => {});
  })));

  const on = () => !!S.me?.abyss?.on;
  const stars = (m, cls = '') => `<span class="ab-stars${cls ? ` ${cls}` : ''}" aria-label="${$t('звёзд: {0} из 3', bits(m))}">${[1, 2, 4].map((b) => `<i class="${(m || 0) & b ? 'on' : ''}">${STAR}</i>`).join('')}</span>`;
  // награда сундука этажа значками (лист этажа и итог боя)
  const chestBadges = (rw) => rewardBadges(rw).map((b) => `<span class="ab-rw"${b.rc ? ` style="--rc:${b.rc}"` : ''}><i>${b.ic}</i><b>${b.n}</b><small>${b.t}</small></span>`).join('');
  const sealChip = (seal) => {
    if (!seal) return '';
    const [what, whom] = SEAL_SHORT[seal.kind] ? SEAL_SHORT[seal.kind](seal) : [seal.text, ''];
    return `<span class="qt-rule ${SEAL_TONE[seal.kind] || 'both'}" title="${esc(seal.text)}"><b>${esc(what)}</b>${whom ? `<small>${esc(whom)}</small>` : ''}</span>`;
  };
  // когда приём: at / every — ходы главаря (с первого хода его стороны); у Стражей — ходы игрока
  const whenText = (c) => {
    if (c.k === 'guards') return $t('{0} {1} на всех стражей, Ярость — {2} {3}', c.turns, pl(c.turns, 'ход', 'хода', 'ходов'), c.rage, pl(c.rage, 'ход', 'хода', 'ходов'));
    if (c.k === 'charge') return $t('удар — каждый {0}-й ход главаря', c.every);
    if (!c.every) return $t('всегда, весь бой');
    return c.at > 1 ? $t('с {0}-го хода главаря, потом раз в {1} {2}', c.at, c.every, pl(c.every, 'ход', 'хода', 'ходов'))
      : $t('с первого хода главаря, потом раз в {0} {1}', c.every, pl(c.every, 'ход', 'хода', 'ходов'));
  };
  const cbRow = (c) => `<details class="qt-ab ab-cb k-${c.k}"><summary>${cbIc(c.k, 'lg')}<span class="qt-ab-t"><b>${esc(c.name)}</b><small>${esc(c.short)}</small></span><i class="qt-ab-chev">${ABL_CHEV}</i></summary>
    <div class="qt-ab-d">${esc(c.text)}<small class="ab-when">${whenText(c)}</small></div></details>`;

  // ---------- забег этажа ----------
  const giftArt = (id, cls = '') => `<i class="ab-ga${cls ? ` ${cls}` : ''}" aria-hidden="true">${GIFT_ART.includes(id)
    ? `<img src="${giftSrc(id)}" alt="" width="192" height="192" decoding="async">` : ICON.bolt}</i>`;
  // картинки даров — с началом боя забега, после которого будет выбор (не последний зал этажа): к итогу не ждать сети
  let giftReady = null;
  const giftWarm = () => (giftReady ||= Promise.all(GIFT_ART.map((id) => {
    const im = new Image();
    im.src = giftSrc(id);
    return (im.decode ? im.decode() : Promise.resolve()).catch(() => {});
  })));
  // портрет тянки команды: корона капитана, стиль, метка Луны или «Уз» (pct); в забеге (hp) вместо Красоты — Харизма полосой
  // и числом, павшая — серая и «пала»
  const por = (id, { cap = false, pct = 0, hp } = {}) => {
    const c0 = S.CARDS[id];
    if (!c0) return '';
    const run = hp !== undefined && hp !== null, down = run && !(hp > 0);
    const tail = run ? `<i class="ab-hp" aria-hidden="true"><i style="width:${(Math.min(1, Math.max(0, hp)) * 100).toFixed(1)}%"></i></i><b>${down ? $t('пала') : `${Math.max(1, Math.round(hp * 100))}%`}</b>`
      : `<b>${fmt(S.me.cards[id]?.stats?.beauty ?? c0.base.beauty)}</b>`;
    return `<span class="qt-por${run ? ' ab-hpp' : ''}${down ? ' down' : run && hp < 0.35 ? ' low' : ''}" style="--rc:var(--r-${c0.rarity})" title="${esc(c0.name)}">${cap ? `<i class="qt-por-cap">${ICON.crown}</i>` : ''}<i class="qt-por-a">${avatarHtml(id)}</i>${c0.style ? `<i class="qt-por-s">${IC(`style-${c0.style}`)}</i>` : ''}${pct ? `<em class="qt-por-t ${pct > 0 ? 'up' : 'dn'}">${pct > 0 ? '+' : '−'}${Math.abs(pct)}%</em>` : ''}${tail}</span>`;
  };
  // Дар Бездны на выбор (после выигранного зала забега) — карточками: картинка, название, что даёт; без советов, какой брать.
  // Сразу после победы — в итоге боя (05.12.2026, хозяин игры: «сделай сразу после победы их выбор»; выбор — на месте,
  // gotGift); не выбрал там — в листе над командой (без дара в бой нельзя). h — половина IV этажа или ''.
  // pre — дар перед 1-м залом (06.12.2026, второй разбор тестера, пункт 7): выбор на листе до боя ({ sel } — выбранный, его можно
  // сменить до «В бой»), на сервер он уходит с «В бой» (start)
  const giftCards = (offer, f, h, pre = null) => `<div class="ab-gc${pre ? ' pre' : ''}" role="group" aria-label="${$t('Дар Бездны')}">
      <div class="ab-gc-h"><b>${$t('Дар Бездны')}</b>${offer.length > 1 ? `<small>${$t('Выбери один из {0}', offer.length)}</small>` : ''}</div>
      <div class="ab-gc-l" style="--n:${offer.length}">${offer.map((g, i) => {
        const on = !!pre && pre.sel === g.id;
        return `<button class="ab-gc-c${on ? ' sel' : ''}" data-a="abyssGift" data-g="${esc(g.id)}" data-f="${f}" data-h="${h}"${pre ? ` data-pre="1" aria-pressed="${on}"` : ''} style="--k:${i}">
        ${giftArt(g.id)}<b>${esc(g.name)}</b><small>${esc(g.text)}</small>${on ? `<i class="ab-gc-ok" aria-hidden="true">${CHECK_SVG2}</i>` : ''}</button>`;
      }).join('')}</div></div>`;
  // дар перед 1-м залом: предложенные (лист, F.first — у половины без забега) и выбранный здесь (S.abFirst, ключ «этаж.половина»)
  const firstOf = (F, f, h, run, room) => (!run && room.open && room.n === F.rooms[0].n ? F.first?.[h] || null : null);
  const firstSel = (first, f, h) => { const g = S.abFirst?.[`${f}.${h}`]; return first && first.some((x) => x.id === g) ? g : null; };
  // взятые дары забега (те, что действуют в каждом бою) — строкой под командой
  const giftsHtml = (gifts) => (gifts?.length ? `<div class="ab-gifts">${gifts.map((g) => `<span class="ab-gift">${giftArt(g.id, 'sm')}<span><b>${esc(g.name)}</b><small>${esc(g.text)}</small></span></span>`).join('')}</div>` : '');
  const runTag = () => `<em class="ab-rtag">${$t('забег')}</em>`;
  // «Стражи», первая фаза (как guardPhase на сервере): стоит хоть один страж и нет Ярости — злодей только бьёт, отсчёт до его
  // приёма не идёт (app.js: queenBarHtml и счётчик приёма в показе ходов)
  const calm = (st) => {
    const Y = st?.abyss;
    return !!(Y && Y.boss && (Y.cb || []).includes('guards') && !(Y.rage > 0) && st.sides.B.units.some((u) => u.sentry && u.alive));
  };

  // ---------- плитка на арене (вместо плитки Испытаний) ----------
  function plate(m) {
    const a = m.abyss;
    if (!a?.on) return '';
    if (!a.open) {
      return `<div class="panel qt-plate ux-qt ab-plate locked"><i class="ab-pl-bg" aria-hidden="true"></i><div class="qt-txt"><small class="qt-k">${$t('Бездна')}</small>
        <small class="qt-sub">${$t('откроется на острове')}</small><b class="qt-boss">${esc(S.roster.islands[a.island ?? 3]?.name || '')}</b></div></div>`;
    }
    const all = a.stars >= a.max;
    const goal = all ? $t('все звёзды недели') : a.next ? $t('этаж {0} · зал {1}', ROMAN[a.next.f], ((a.next.n - 1) % 3) + 1) : $t('новая неделя');
    // фон — бездна того этажа, что написан на плитке (хозяин игры: «два первых этажа остров с провалом третьи и четвертные этаж
    // провал на плато»): I–II — остров с провалом, III–IV и «все звёзды недели» — тот же провал изнутри острова, за пещерой, куда
    // ведёт мост (.deep, блок ABYSS03 skin.css; прежний «провал на плато» был из другого мира — перерисован 04.12.2026).
    // Не по этажу, до которого игрок дошёл: надпись и фон должны совпадать — 04.12.2026 хозяин игры выбрал это из двух
    // вариантов («Вариант 2»: у игрока 23/36, дошедшего до IV, «этаж II · зал 2» и остров)
    const deep = all || (a.next?.f ?? 0) >= 2;
    return `<div class="panel qt-plate ux-qt ab-plate${all ? ' done' : ''}${deep ? ' deep' : ''}" data-a="abyssOpen" role="button"><i class="ab-pl-bg" aria-hidden="true"></i>
      <div class="qt-txt"><small class="qt-k">${$t('Бездна')}</small><b class="qt-boss ab-pl-n"><i>${STAR}</i>${a.stars}<small>/${a.max}</small></b><small class="qt-sub${all ? ' done' : ''}">${goal}</small></div>
      <div class="qt-en ab-pl-t"><small${a.endsAt - now() < DAY ? ' class="soon"' : ''}>${$t('смена через {0}', fmtLeft(a.endsAt - now()))}</small></div>
    </div>`;
  }

  // ---------- лист ----------
  // обе картинки шапки — заранее, пока идёт запрос листа: смена этажа I–II ↔ III–IV не мигает пустой шапкой
  // картинка победы — с началом боя: итог не ждёт сети
  let winReady = false;
  const winWarm = () => { if (!winReady) { winReady = true; const im = new Image(); im.decoding = 'async'; im.src = WIN_ART; } };
  let heroReady = false;
  const heroWarm = () => {
    if (heroReady) return;
    heroReady = true;
    for (const src of HERO_SRC) { const im = new Image(); im.decoding = 'async'; im.src = src; }
  };
  // keep — вернуться на тот же зал, половину и команду («‹ К Бездне» со страницы команд; разбор 04.12.2026, пункт 7: раньше
  // лист открывался на первом незакрытом зале); без него — первый незакрытый зал, а в первый заход недели — сначала
  // заставка недели (weekIntro)
  async function open(keep = null) {
    heroWarm();
    ctx.arenaWarm?.();
    S.abV = await api('abyss');
    if (keep) Object.assign(S, { abF: keep.f ?? null, abRoom: keep.n ?? null, abHalf: keep.h ?? null, abSlot: keep.slot ?? null });
    else Object.assign(S, { abF: null, abRoom: null, abHalf: null, abSlot: null });
    if (!keep && weekIntro()) return;
    renderSheet();
  }

  // Луна недели — кнопкой к баннеру её верса (разбор 04.12.2026, пункт 14: баннер этого верса идёт всю неделю)
  const moonHtml = (moon) => (moon ? `<button class="ab-moon" data-a="abyssMoon" data-v="${esc(moon.verse)}" style="--vc:${S.VERSES[moon.verse]?.color || '#888'}">${VICON(moon.verse)}<span><b>${$t('Луна недели · «{0}»', esc(moon.name))}</b><small>${$t('тянки этого верса бьют на +{0}%', Math.round(moon.bonus * 100))}</small></span><i class="ab-moon-go" aria-hidden="true">${CHEV_R}</i></button>` : '');
  // прошлая неделя (звёзды и место в «Лидерах» той недели) и рекорд за всё время (разбор 04.12.2026, пункт 10)
  const recHtml = (v) => [
    v.prev ? `<span class="ab-rc">${IC('calendar')}<span>${$t('прошлая неделя')}</span><b><i>${STAR}</i>${v.prev.stars}</b>${v.prev.place ? `<small>#${v.prev.place}</small>` : ''}</span>` : '',
    v.best ? `<span class="ab-rc">${IC('crown-tiara')}<span>${$t('рекорд')}</span><b><i>${STAR}</i>${v.best}</b></span>` : '',
  ].join('');

  // ---------- заставка новой недели ----------
  // Разбор 04.12.2026, пункт 10: первый заход в Бездну на новой неделе — что поменялось: Луна недели, злодеи этажей, печати;
  // итог прошлой недели и рекорд; «Спуститься» — лист. Какую неделю игрок уже видел — localStorage uwuAbyssWk:<id>. Самый
  // первый заход заставку не показывает: сравнивать не с чем, лист объясняет обучение
  const wkKey = () => `uwuAbyssWk:${S.me?.id || 0}`;
  function weekIntro() {
    const v = S.abV;
    if (!v?.open || !v.wk) return false;
    let seen = null;
    try { seen = localStorage.getItem(wkKey()); localStorage.setItem(wkKey(), v.wk); } catch { return false; }
    if (!seen || seen === v.wk) return false;
    const bosses = v.floors.flatMap((F) => F.rooms.flatMap((r) => r.parts.filter((p) => p.kind === 'boss').map((p) => ({ f: F.f, q: p.boss }))));
    const rec = recHtml(v);
    openSheet(`<div class="ab-hero ab-wk-hero">
        <i class="ab-art" aria-hidden="true">${heroImg(false)}</i>
        <button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="ab-hcap">
          <div class="qt-head ab-head"><h2>${$t('Бездна обновилась')}</h2></div>
          <span class="qt-hsub ab-hsub">${IC('calendar')}<span><b>${$t('Новая неделя')}</b><small${v.endsAt - now() < DAY ? ' class="soon"' : ''}>${$t('до смены {0}', fmtLeft(v.endsAt - now()))}</small></span></span>
          ${moonHtml(v.moon)}
        </div>
      </div>
      ${bosses.length ? `<div class="ab-wk-b"><h4>${$t('Злодеи недели')}</h4><div class="ab-wk-vl">${bosses.map(({ f, q }) => `<span class="ab-wk-v"><i class="ab-wk-va">${avatarHtml(q.id)}<i class="ab-wk-cr" aria-hidden="true">${BOSS_CROWN}</i></i><b>${esc(q.name)}</b><small>${$t('этаж {0}', ROMAN[f])}</small></span>`).join('')}</div></div>` : ''}
      <div class="ab-wk-b"><h4>${$t('Печати этажей')}</h4><div class="ab-wk-sl">${v.floors.map((F) => `<div class="ab-wk-s d${F.f}"><b class="ab-wk-n">${ROMAN[F.f]}</b>${sealChip(F.seal)}</div>`).join('')}</div></div>
      ${rec ? `<div class="ab-wk-b"><h4>${$t('Твой результат')}</h4><div class="ab-rec">${rec}</div></div>` : ''}
      <div class="ux-dock qt-dock ab-dock"><div class="qt-dock-i"><b>${$t('Все {0} звёзд снова ждут', v.max)}</b></div>
        <button class="btn primary ux-slash ux-hot qt-go2" data-a="abyssDive"><span>${$t('Спуститься')}</span></button></div>`, 'special');
    const sh = $('#overlay .sheet');
    sh?.classList.add('qt-sh', 'ab-sh', 'ab-wk');
    tut?.refresh?.();
    return true;
  }

  // ---------- «?» — как устроена Бездна ----------
  // Разбор 04.12.2026, пункт 3: строка правил этажа над залами ушла сюда. Окно — поверх листа: лист ждёт под ним (keepSheet)
  // и после закрытия возвращается как был (dismiss → sheetBack). Только правила — без советов «что брать»
  function howSheet() {
    const v = S.abV;
    if (!v) return;
    const row = (ic, k, t) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${IC(ic)}</i><span><b>${k}</b>${t}</span></div>`;
    const st = (k, t) => `<div class="ux-w-rr ab-how-st"><i class="ux-w-ric" aria-hidden="true">${STAR}</i><span><b>${k}</b>${t}</span></div>`;
    const fast = v.floors.map((F) => `${ROMAN[F.f]} — ${F.fast}`).join(', ');
    // «без потерь» — у каждого этажа своё число (05.12.2026: I — 3, II — 2, III–IV — 1)
    const safe = v.floors.map((F) => `${ROMAN[F.f]} — ${F.safe ?? v.safe}`).join(', ');
    const rw = v.floors.map((F) => `<div class="ab-how-rw d${F.f}"><b>${ROMAN[F.f]}</b><span>${ICON.essence}${F.perStar.essence}</span><span>${RWS(F.perStar.iskry)}${fmt(F.perStar.iskry)}</span></div>`).join('');
    const tn = (k) => S.roster.titles?.[k] || k;
    // где у соперниц приёмы главаря и есть ли на неделе стражи — по самим залам недели
    const parts = (F) => F.rooms.flatMap((r) => r.parts);
    const cbF = v.floors.filter((F) => parts(F).some((p) => p.cb.length)).map((F) => ROMAN[F.f]).join(', ');
    const guards = v.floors.some((F) => parts(F).some((p) => p.cb.some((c) => c.k === 'guards')));
    // ориентир второй половины ниже, чем у первой (IV этаж с 10.12.2026), — строка «Половины» говорит об этом
    const halfWeak = v.floors.some((F) => F.rooms.some((r) => r.parts.length > 1 && r.parts[1].power < r.parts[0].power));
    const R = v.run;
    ctx.keepSheet?.(true);
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Как устроена Бездна')}</h2><span class="qt-hsub">${IC('calendar')}<span><b>${$t('Новая Бездна каждую неделю')}</b><small>${$t('смена — в пятницу в 00:00 по Москве')}</small></span></span></div>
      <div class="qt-how"><img class="qt-how-ava" src="/visuals/icons/guide-avatar.webp?v=1" alt="" width="160" height="160" decoding="async"><span><b>${$t('Как пройти')}</b>${R ? $t('Этаж проходится забегом: одна команда идёт по его залам подряд. Взятая звезда — твоя до конца недели, награда — за каждую новую.') : $t('Спускайся зал за залом: звезда в зале открывает следующий. Взятая звезда — твоя до конца недели, награда — за каждую новую.')}
        <button class="btn ab-how-tour" data-a="abyssTour">${$t('Показать, что где')}</button></span></div>
      <div class="ux-w-rb"><h4>${$t('Три звезды зала')}</h4>
        ${st($t('Победа'), $t('зал взят'))}
        ${st($t('Скорость'), $t('победа не дольше стольких твоих ходов: {0}', fast))}
        ${st($t('Без потерь'), $t('в победе упало не больше стольких твоих тянок: {0}', safe))}</div>
      ${R ? `<div class="ux-w-rb"><h4>${$t('Забег')}</h4>
        ${row('team-ok', $t('Команда'), $t('Первый бой этажа закрепляет команду до конца этажа. Харизма и павшие переходят в следующий зал, «без потерь» считает только павших в этом бою.'))}
        ${R.rest ? row('stat-charisma', $t('Передышка'), $t('После выигранного зала выжившие лечатся на {0}% Харизмы.', Math.round(R.rest * 100))) : ''}
        ${R.gifts ? row('gift', $t('Дар Бездны'), $t('После выигранного зала, кроме последнего, — один дар из трёх на выбор.')) : ''}
        ${row('clock', $t('Поражение'), $t('Этот зал снова: Харизма и павшие — как при входе в него. Пали все в первом зале — забег сначала, взятые звёзды остаются.'))}
        ${row('guard', $t('Щиты и лечение'), `${R.shieldCap ? $t('Щит твоей тянки держится, пока его не пробьют, — до {0}% её Харизмы.', Math.round(R.shieldCap * 100)) : $t('Щит твоей тянки держится, пока его не пробьют.')}${R.heal > 1 ? ` ${$t('Лечение твоих тянок — ×{0}.', Number(R.heal).toLocaleString(locale()))}` : ''}`)}
        ${row('door-open', $t('Заново'), $t('Этаж можно начать заново в любой момент — кнопкой под командой забега.'))}</div>` : ''}
      <div class="ux-w-rb"><h4>${$t('Правила')}</h4>
        ${row('swords', $t('Этажи'), $t('Четыре этажа по три зала. В третьем зале этажа — злодей.'))}
        ${row('lock', $t('Печать'), $t('У каждого этажа своё правило боя — оно рядом с номером этажа.'))}
        ${cbF ? row('boss-move', $t('Приёмы главаря'), $t('Этажи с приёмами у соперниц: {0}. Что делает каждый — в карточке зала.', cbF)) : ''}
        ${guards ? row('guard', $t('Стражи'), $t('Стражи только бьют. Пока стоит хоть один страж и нет Ярости, злодей тоже только бьёт — без навыка и своего приёма.')) : ''}
        ${row('team-ok', $t('Половины'), `${$t('В залах IV этажа по две половины, у каждой свой забег. Тянка бьётся только в одной из них; звезда зала — та, что взята в обеих.')}${halfWeak ? ` ${$t('Вторая половина слабее первой — под вторую команду.')}` : ''}`)}
        ${v.moon ? row('star-gold', $t('Луна недели'), $t('Тянки верса недели бьют на +{0}%.', Math.round(v.moon.bonus * 100))) : ''}
        ${row('chest-abyss', $t('Сундук этажа'), $t('Все 9 звёзд этажа — сундук.'))}
        ${row('crown-premium', $t('Опыт и пропуск'), $t('Опыт и очки пропуска даёт первая победа в каждом зале за неделю, на IV этаже — в каждой половине. Повторные бои и поражения их не дают.'))}</div>
      <div class="ux-w-rb"><h4>${$t('Награда за новую звезду')}</h4><div class="ab-how-rws">${rw}</div></div>
      <div class="ux-w-rb"><h4>${$t('Титулы')}</h4>
        ${row('crown-tiara', $t('«{0}»', esc(tn('abyss'))), $t('все {0} звёзд за одну неделю', v.max))}
        ${row('crown-tiara', $t('«{0}»', esc(tn('queen'))), $t('первая победа над злодеем IV этажа'))}</div>`);
    ctx.keepSheet?.(false);
    const sh = $('#overlay .sheet');
    if (sh) { sh.dataset.abyss = 'how'; sh.classList.add('qt-sh', 'ux-w-rsh', 'ab-how'); }
  }
  // крестик, смахивание, «Назад» Telegram у окна «?» — обратно в лист как был; лист не дождался — собрать заново
  function dismiss() {
    if ($('#overlay .sheet')?.dataset.abyss !== 'how') return false;
    if (!ctx.sheetBack?.()) renderSheet();
    return true;
  }
  // этаж, зал и половина по умолчанию: зал идущего забега (первого по этажам); забегов нет — первый зал первого открытого этажа,
  // где взяты не все звёзды (забег начинается с него; у IV этажа — половина, где их не хватает); всё взято — последний этаж
  function pickRoom(v) {
    for (const F of v.floors) {
      const i = (F.runs || []).findIndex(Boolean);
      if (i >= 0) return { f: F.f, n: F.runs[i].room, h: F.runs.length > 1 ? i : null };
    }
    for (const F of v.floors) {
      if (!F.rooms[0].open || F.stars >= 9) continue;
      const two = F.rooms[0].parts.length > 1;
      return { f: F.f, n: F.rooms[0].n, h: two ? [0, 1].find((i) => F.rooms.some((r) => bits(r.halves?.[i]?.m || 0) < 3)) ?? 0 : null };
    }
    const F = v.floors[v.floors.length - 1];
    return { f: F.f, n: F.rooms[0].n, h: null };
  }
  // выбранные этаж, зал и половина (S.abF, S.abRoom, S.abHalf; не выбраны — pickRoom, на другом этаже — зал его забега или
  // первый) и забег этой половины — один расчёт на лист и «В бой»
  function cur(v) {
    const def = pickRoom(v);
    const f = S.abF ?? def.f, F = v.floors[f];
    const here = (F.runs || []).find(Boolean)?.room;
    const room = F.rooms.find((r) => r.n === S.abRoom) || F.rooms.find((r) => r.n === (f === def.f ? def.n : null)) || F.rooms.find((r) => r.n === here) || F.rooms[0];
    const halves = room.parts.length > 1;
    let h = 0;
    if (halves) {
      const runH = [0, 1].find((i) => runAt(F, i)?.room === room.n);
      const defH = f === def.f && room.n === def.n ? def.h : null;
      h = S.abHalf ?? defH ?? runH ?? (room.halves?.[0] && !room.halves?.[1] ? 1 : 0);
    }
    return { f, F, room, halves, h, part: room.parts[h], run: runAt(F, h) };
  }
  // команда на зал: слоты, которые подходят под печать этажа; выбранный здесь, иначе тот, что брал в этот зал (сервер помнит),
  // иначе основная, если подходит, иначе первый подходящий
  function teamPick(seal, saved) {
    const slots = hasSlots() ? S.me.slots : [S.me.team];
    const ok = slots.map((t) => !!t && t.ok !== false && t.ids.length === 5 && sealOk(seal, t.ids, S));
    let sel = S.abSlot ?? null;
    if (sel === null || !ok[sel]) sel = saved !== null && saved !== undefined && ok[saved] ? saved : ok[mainSlot()] ? mainSlot() : ok.findIndex(Boolean);
    if (sel < 0) sel = null;
    return { slots, ok, sel, team: sel === null ? null : slots[sel] };
  }
  const oppName = (p) => (p.kind === 'boss' ? p.boss?.name || p.name : $t('Отряд «{0}»', p.verseName));
  // коротко — для тесных мест (строки залов IV этажа, вкладки половин): у отряда — короткое имя верса, у злодея — его имя
  const oppShort = (p) => (p.kind === 'boss' ? p.boss?.name || p.name : S.VERSES[p.verse]?.short || p.verseName);
  // строка зала из двух половин (IV этаж; разбор 04.12.2026: столбик названий приёмов и обрезанное «Отряд ···» не читались) —
  // по строке на половину: номер, кто там, приёмы значками, звёзды этой половины
  const halfRows = (r, F) => `<span class="ab-hrows">${r.parts.map((p, i) => `<span class="ab-hrow"><em class="ab-hn" aria-label="${$t('Половина {0}', i + 1)}">${i + 1}</em><b>${esc(oppShort(p))}</b>${runAt(F, i)?.room === r.n ? runTag() : ''}${p.cb.length ? `<span class="ab-hcb">${p.cb.map((c) => cbIc(c.k)).join('')}</span>` : ''}${r.open ? stars(r.halves?.[i]?.m || 0, 'xs') : ''}</span>`).join('')}</span>`;
  const cbLine = (p) => p.cb.map((c) => `<span class="ab-cbt k-${c.k}">${cbIc(c.k)}${esc(c.name)}</span>`).join('');
  // приёмы зала строкой; у зала из двух половин — строка на половину с её номером (как на вкладках «Половина 1 / 2»).
  // На I–II приёмов нет — и строки нет: «без приёмов» трижды подряд в каждом зале только шумело (разбор 04.12.2026)
  const cbLines = (r) => (r.parts.every((p) => !p.cb.length) ? '' : `<small class="ab-cbs-l${r.parts.length > 1 ? ' two' : ''}">${r.parts.length > 1
    ? r.parts.map((p, i) => `<span class="ab-cbh"><em class="ab-hn" aria-label="${$t('Половина {0}', i + 1)}">${i + 1}</em>${cbLine(p)}</span>`).join('')
    : cbLine(r.parts[0])}</small>`);
  // герб соперницы в строке зала: отряд — значок его верса в кольце цвета верса, злодей — его лицо в золотом кольце с короной;
  // у зала из двух половин — два герба внахлёст. Номер зала — уголком на гербе
  const emblem = (p) => (p.kind === 'boss'
    ? `<i class="ab-em boss" aria-hidden="true"><i class="ab-em-a">${avatarHtml(p.boss?.id)}</i><i class="ab-em-cr">${BOSS_CROWN}</i></i>`
    : `<i class="ab-em" style="--vc:${S.VERSES[p.verse]?.color || '#8f6bff'}" aria-hidden="true">${VICON(p.verse)}</i>`);
  const emblems = (r, k) => `<span class="ab-ems${r.parts.length > 1 ? ' two' : ''}">${r.parts.map(emblem).join('')}<b class="n">${k}</b></span>`;

  function renderSheet() {
    const v = S.abV, R0 = S.roster;
    if (!v) return;
    const { f, F, room, halves, h, part, run } = cur(v);
    const k0 = F.rooms[0].n; // первый зал этажа: забег начинается с него
    const first = firstOf(F, f, halves ? h : 0, run, room), fSel = firstSel(first, f, halves ? h : 0);
    // команда: в забеге — закреплённая (слоты не выбираются), без него — слот под печать этажа
    const pick = run ? null : teamPick(F.seal, room.slot?.[h]);
    const team = run ? { ids: run.ids, captain: run.captain } : pick.team;
    const myPower = !team ? 0 : run ? teamPowerOf(run.ids) : pick.sel === mainSlot() ? S.me.power : team.power || teamPowerOf(team.ids);
    const left = fmtLeft(v.endsAt - now());

    // этажи — спуск: чем ниже этаж, тем темнее плашка (d0…d3), III–IV — с малиновой каймой (там приёмы главаря); римская
    // цифра, звёзды этажа; все 9 — золотая галочка на углу; закрытый — замок (первый зал этажа ещё закрыт); идёт забег — точка
    const floors = v.floors.map((x) => {
      const lock = !x.rooms[0].open, full = x.stars >= 9, ran = (x.runs || []).some(Boolean);
      return `<button class="ab-ft d${x.f}${x.f === f ? ' on' : ''}${lock ? ' lock' : ''}${full ? ' full' : ''}${ran ? ' run' : ''}" data-a="abyssFloor" data-f="${x.f}" role="tab" aria-selected="${x.f === f}">
        <b>${ROMAN[x.f]}</b><small>${lock ? `<i class="ab-lk">${STEP_LOCK}</i>` : `<i class="ab-st1">${STAR}</i>${x.stars}/9`}</small>${full ? `<i class="ab-ft-ok" aria-hidden="true">${CHECK_SVG2}</i>` : ''}</button>`;
    }).join('');
    // правила звёзд строкой над залами больше нет (разбор 04.12.2026): условия — в карточке выбранного зала с отметками
    // (goals ниже), всё правило Бездны — в окне «?» у заголовка (abyssHow)
    const chestRw = chestBadges(F.chest.reward);
    const chest = `<div class="ab-chest${F.chest.got ? ' got' : ''}">
        <i class="ab-ch-ic" aria-hidden="true">${IC('chest-abyss')}</i>
        <span class="ab-ch-t"><b>${F.chest.got ? $t('Сундук этажа взят') : $t('Сундук этажа — за {0} звёзд', F.chest.need)}</b>
          <span class="ab-ch-p"><span class="ab-ch-bar"><i style="width:${Math.min(100, (F.stars / F.chest.need) * 100).toFixed(1)}%"></i></span><small>${Math.min(F.stars, F.chest.need)}/${F.chest.need}</small></span></span>
        <span class="ab-ch-rw">${F.chest.got ? `<i class="qt-ok">${CHECK_SVG2}</i>` : chestRw}</span>
      </div>`;
    // залы этажа: герб соперницы с номером зала, имя, приёмы, звёзды; закрытый — «возьми звезду в зале N»; зал, где сейчас
    // забег, — с меткой «забег». Цвет строки — по глубине этажа (d0…d3), а не цвета ступеней Испытаний (t2…t5): там они
    // значили сложность, здесь номер зала красился в золото и алый без смысла
    const rooms = F.rooms.map((r) => {
      const k = roomK(r.n), two = r.parts.length > 1;
      if (!r.open) {
        return `<div class="qt-step ab-rm d${f} lock${two ? ' two' : ''}">${emblems(r, k)}<div class="grow"><span class="qt-st-h">${$t('Возьми звезду в зале {0}', k > 1 ? k - 1 : $t('{0} этажа {1}', 3, ROMAN[f - 1] || ''))}</span>${two ? halfRows(r, F) : cbLines(r)}</div><i class="qt-lock" aria-hidden="true">${STEP_LOCK}</i></div>`;
      }
      const at = (F.runs || []).some((x) => x?.room === r.n);
      const body = two ? halfRows(r, F) : `<span class="qt-st-h"><span class="ab-nm">${esc(oppName(r.parts[0]))}</span>${at ? runTag() : ''}</span>${cbLines(r)}`;
      return `<div class="qt-step ab-rm d${f}${two ? ' two' : ''}${r.n === room.n ? ' sel' : ''}${bits(r.stars) >= 3 ? ' done' : ''}${at ? ' run' : ''}" data-a="abyssRoom" data-n="${r.n}" role="radio" aria-checked="${r.n === room.n}">
        ${emblems(r, k)}
        <div class="grow">${body}</div>
        ${stars(r.stars)}</div>`;
    }).join('');

    // выбранный зал: половины IV этажа (у каждой свой забег — точка), соперница, приёмы главаря. На вкладке — ориентир половины
    // (10.12.2026, хозяин игры выбрал «4а»: вторая половина слабее первой — разницу видно, не переключая вкладки)
    const halfTabs = halves ? `<div class="ab-halves" role="tablist">${room.parts.map((p, i) => `<button class="ab-hf${i === h ? ' on' : ''}${runAt(F, i) ? ' run' : ''}" data-a="abyssHalf" data-h="${i}" role="tab" aria-selected="${i === h}">
        <small>${$t('Половина {0}', i + 1)}<i class="ab-hf-pw">${fmt(p.power)}</i></small><b>${esc(oppShort(p))}</b>${stars(room.halves?.[i]?.m || 0, 'sm')}</button>`).join('')}</div>` : '';
    // три звезды выбранного зала (на IV этаже — выбранной половины): условие и отметка, взята ли (разбор 04.12.2026: вместо
    // голых ★★☆ и строки правил этажа над залами); «без потерь» — у этажа своё число (05.12.2026)
    const safe = F.safe ?? v.safe;
    const gm = halves ? room.halves?.[h]?.m || 0 : room.stars;
    const goalHead = halves ? $t('Звёзды половины {0}', h + 1) : $t('Звёзды зала');
    const goal = (bit, text) => `<div class="ab-gl${gm & bit ? ' on' : ''}" role="listitem"><i class="ab-gl-st" aria-hidden="true">${STAR}</i><span>${text}</span>${gm & bit ? `<i class="ab-gl-ok" aria-label="${$t('взята')}">${CHECK_SVG2}</i>` : ''}</div>`;
    const goals = `<div class="ab-goals"><b class="ab-gl-h">${goalHead}</b><div class="ab-gls" role="list" aria-label="${goalHead}">
        ${goal(1, $t('победа'))}${goal(2, $t('не дольше {0} {1}', F.fast, pl(F.fast, 'твоего хода', 'твоих ходов', 'твоих ходов')))}${goal(4, safe ? $t('упало не больше {0}', safe) : $t('без потерь'))}</div></div>`;
    const B = R0.battle || {};
    let opp;
    if (part.kind === 'boss') {
      const q = part.boss, sty = R0.styles[q.style], beater = styleBeater(q.style);
      const mv = q.move || {};
      opp = `<div class="qt-queen ab-q">
          <div class="qt-qcard">${cardHtml(q.id, { preview: true, noVerse: true, big: true })}<i class="qt-cr">${BOSS_CROWN}</i></div>
          <div class="grow"><small>${$t('Злодей зала · {0} ур.', q.level)}</small><b>${esc(q.name)}</b>
            <span class="qt-meta">${esc(part.verseName)} · ${esc(R0.roles[q.role]?.label || '')}</span>
            ${sty ? `<span class="qt-sty">${IC(`style-${q.style}`)}<span><b>${esc(sty.label)}</b>${beater ? `<small>${$t('сильнее бьют {0}', STYLE_MANY[beater] || '')}</small>` : ''}</span></span>` : ''}
            ${part.guards?.length ? `<span class="ab-gd"><small>${$t('Стражи')}</small>${part.guards.map((g) => `<i class="ab-gd-a">${avatarHtml(g.id)}</i>`).join('')}</span>` : ''}</div>
        </div>
        ${mv.name ? `<details class="qt-ab sig ab-mv"><summary><i class="qt-ab-ic" aria-hidden="true">${IC('boss-move')}</i><span class="qt-ab-t"><b>${esc(mv.name)}</b><small>${mv.every ? $t('раз в {0} {1}', mv.every, pl(mv.every, 'ход', 'хода', 'ходов')) : ''}</small></span><i class="qt-ab-chev">${ABL_CHEV}</i></summary><div class="qt-ab-d">${esc(mv.text || '')}</div></details>` : ''}`;
    } else {
      const cap = part.captain;
      opp = `<div class="ab-sq" style="--vc:${S.VERSES[part.verse]?.color || '#888'}">
          <div class="ab-sq-h">${VICON(part.verse)}<span><small>${$t('Отряд верса')}</small><b>${$t('«{0}»', esc(part.verseName))}</b></span></div>
          <div class="ab-sq-c">${(part.cards || []).map((c) => {
            const card = S.CARDS[c.id];
            return `<span class="ab-sqm" style="--rc:var(--r-${card?.rarity || 'common'})">${c.id === cap ? `<i class="qt-por-cap">${ICON.crown}</i>` : ''}<i class="ab-sqm-a">${avatarHtml(c.id)}</i><b>${$t('{0} ур.', c.level)}</b></span>`;
          }).join('')}</div>
        </div>`;
    }
    const lead = part.kind === 'boss' ? $t('главарь — сам злодей') : $t('главарь — капитан отряда {0}', esc(S.CARDS[part.captain]?.name || ''));
    const cbs = part.cb.length ? `<div class="ab-cbs"><div class="ab-cbs-h"><b class="qt-sk-h">${$t('Приёмы главаря')}</b><small>${lead}</small></div>${part.cb.map(cbRow).join('')}</div>`
      : `<div class="ab-cbs none"><small>${$t('На этом этаже у соперниц нет приёмов главаря — только сила и печать этажа')}</small></div>`;

    // команда: пять портретов (Луна недели — «+20%», «Узы верса» — «−35%» у тянок не из верса); в забеге — Харизма каждой
    const moon = v.moon, bond = part.cb.find((c) => c.k === 'bond') ? part.bond : null;
    const bondCut = part.cb.find((c) => c.k === 'bond')?.cut ?? 0.35;
    const pctOf = (id) => {
      const c0 = S.CARDS[id];
      if (!c0) return 0;
      let d = 1;
      if (moon && c0.verse === moon.verse) d *= 1 + moon.bonus;
      if (bond && c0.verse !== bond) d *= 1 - bondCut;
      return Math.round((d - 1) * 100);
    };
    // IV этаж: тянки из другой половины этого зала — победа здесь сбросит её звёзды (сервер: finishAbyss, halves); тянки из
    // забега другой половины — сюда нельзя (сервер: startAbyss)
    const other = halves ? room.halves?.[1 - h] : null, othRun = halves ? runAt(F, 1 - h) : null;
    const busy = !run && team && othRun ? team.ids.filter((id) => othRun.ids.includes(id)) : [];
    const clash = !run && team && other?.ids ? team.ids.filter((id) => other.ids.includes(id)) : [];
    const noTeam = (() => {
      if (team) return '';
      if (!restricts(F.seal)) return `<div class="qt-noteam">${$t('Собери команду из пяти тянок в «Командах».')}</div>`;
      // сборка под печать: «only» — сильнейшая, где тянок стиля не меньше её числа (buildFor с min), «Без Mythic» — без Mythic
      const kind = F.seal.kind === 'only' ? F.seal.style : 'noMythic', min = F.seal.kind === 'only' ? sealMin(F.seal) : 5;
      const bt = buildFor(kind, min), free = hasSlots() ? S.me.slots.findIndex((t) => !t) : -1;
      if (!bt) return `<div class="qt-noteam">${$t('Для печати «{0}» пока не хватает подходящих тянок.', esc(F.seal.text))}</div>`;
      if (free < 0) return `<div class="qt-noteam">${$t('Ни одна команда не подходит под «{0}», а свободных слотов нет. Освободи слот или пересобери его в «Командах».', esc(F.seal.text))}</div>`;
      return `<div class="qt-noteam">${$t('Ни одна команда не подходит под «{0}».', esc(F.seal.text))}<button class="btn primary" data-a="abyssBuild" data-k="${kind}" data-m="${min}" data-i="${free}">${$t('Собрать под печать в слот {0}', free + 1)}</button></div>`;
    })();
    const pct = team ? Math.round((myPower / part.power - 1) * 100) : 0;
    const vs = team ? `<div class="ab-vs"><span>${$t('Ориентир зала')}</span><b>${fmt(part.power)}</b><em class="${pct >= 0 ? 'ok' : 'bad'}">${pct === 0 ? $t('силы равны') : $t('ты {0}', `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`)}</em></div>` : '';
    const teamRow = run ? `<div class="qt-team ab-team ab-run">
        <div class="qt-team-h ok"><i class="qt-ready-ic" aria-hidden="true">${IC('team-ok')}</i><b>${$t('Команда забега')}</b><span class="qt-pow">${fmt(myPower)}${IC('beauty')}</span></div>
        <div class="qt-pors">${run.ids.map((id, i) => por(id, { cap: id === run.captain, pct: pctOf(id), hp: run.hp[i] })).join('')}</div>
        ${giftsHtml(run.gifts)}
        ${vs}
        <button class="btn ab-reset" data-a="abyssReset" data-f="${f}" data-h="${halves ? h : ''}"><span>${$t('Начать этаж заново')}</span></button>
      </div>`
      : `<div class="qt-team ab-team">
        <div class="qt-team-h${team ? ' ok' : ''}">${team ? `<i class="qt-ready-ic" aria-hidden="true">${IC('team-ok')}</i><b>${$t('Команда готова')}</b><span class="qt-pow">${fmt(myPower)}${IC('beauty')}</span>` : `<b>${$t('Команда')}</b>`}<button class="btn qt-edit" data-a="abyssTeams" data-i="${pick.sel ?? ''}">${$t('Команды')}</button></div>
        ${restricts(F.seal) ? `<small class="qt-rule-n">${$t('печать: {0}', esc(F.seal.text))}</small>` : ''}
        ${room.open && room.n === k0 ? `<small class="qt-rule-n ab-lock-n">${$t('эта команда пройдёт весь этаж')}</small>` : ''}
        ${hasSlots() && pick.slots.filter(Boolean).length > 1 ? `<div class="hs-wrap mid"><div class="qt-slots">${pick.slots.map((t, i) => (t ? `<button class="qt-sl ${i === pick.sel ? 'on' : ''} ${pick.ok[i] ? '' : 'no'}" data-a="abyssSlot" data-i="${i}" ${pick.ok[i] ? '' : 'disabled'}>
            <b>${i === mainSlot() ? `${ICON.crown}` : ''}${esc(slotName(t, i))}</b><small>${pick.ok[i] ? `${$t('сила {0}', fmt(i === mainSlot() ? S.me.power : t.power))}` : $t('не подходит')}</small></button>` : '')).join('')}</div>${HS_ARROWS}</div>` : ''}
        ${team ? `<div class="qt-pors">${team.ids.map((id) => por(id, { cap: id === team.captain, pct: pctOf(id) })).join('')}</div>
          ${vs}
          ${busy.length ? `<div class="ab-clash">${$t('{0} из этих тянок уже в забеге половины {1}', busy.length, 2 - h)}</div>`
            : clash.length ? `<div class="ab-clash">${$t('{0} из этих тянок уже бились в половине {1}: победа здесь сбросит её звёзды', clash.length, 2 - h)}</div>` : ''}` : noTeam}
      </div>`;

    // полоса «В бой»: зал, половина, награда за новую звезду; нельзя — почему; другой зал этажа, пока забег не там, — «К залу N»
    let why = '', whySub = '', go = null;
    if (!v.open) why = $t('Бездна откроется на острове «{0}»', esc(S.roster.islands[v.island]?.name || ''));
    else if (!room.open) { why = $t('Зал закрыт'); whySub = $t('сначала возьми звезду в предыдущем зале'); }
    else if (run?.offer) why = $t('Выбери Дар Бездны');
    else if (run && room.n !== run.room) {
      why = room.n < run.room ? $t('Этот зал забег уже прошёл') : $t('Забег этажа сейчас в зале {0}', roomK(run.room));
      if (room.n < run.room) whySub = $t('сыграть снова — «Начать этаж заново»');
      go = run.room;
    } else if (!run && room.n !== k0) { why = $t('Забег этажа начинается с зала 1'); go = k0; }
    else if (!team) { why = $t('Нужна команда'); whySub = restricts(F.seal) ? $t('под печать «{0}»', esc(F.seal.text)) : $t('собери её в «Командах»'); }
    else if (busy.length) { why = $t('Эти тянки уже в забеге половины {0}', 2 - h); whySub = $t('возьми другую команду'); }
    else if (first && !fSel) why = $t('Выбери Дар Бездны');
    const got = bits(room.stars);
    const btn = go ? `<button class="btn primary ux-slash ux-hot qt-go2" data-a="abyssRoom" data-n="${go}" data-h="${halves ? h : ''}"><span>${$t('К залу {0}', roomK(go))}</span></button>`
      : `<button class="btn primary ux-slash ux-hot qt-go2" data-a="abyssGo" ${why ? 'disabled' : ''}><span>${$t('В бой')}</span></button>`;
    const dock = `<div class="ux-dock qt-dock ab-dock">
        <div class="qt-dock-i">${why ? `<b>${why}</b>${whySub ? `<small>${whySub}</small>` : ''}`
          : `<b>${$t('Этаж {0} · зал {1}', ROMAN[f], roomK(room.n))}${halves ? ` · ${$t('половина {0}', h + 1)}` : ''}</b><small>${got >= 3 ? $t('все 3 звезды взяты') : `${$t('за звезду')} <span class="ab-dk-rw">${ICON.essence}${F.perStar.essence}</span><span class="ab-dk-rw">${RWS(F.perStar.iskry)}${F.perStar.iskry}</span>`}</small>`}</div>
        ${btn}</div>`;

    // друзья, у которых на этой неделе есть звёзды Бездны (сервер — abyssView.friends), — строкой-кнопкой в «Лидеры» → «Бездна»
    // (разбор 04.12.2026: вкладка есть, а с листа туда не попасть); друзей со звёздами нет — та же строка без лиц. Лиц — до
    // четырёх, на экране до 370 px — три: «+N» на оба случая (em.w / em.n, правило — блок ABYSS05 skin.css)
    const frs = v.friends || [];
    const friends = `<button class="ab-frs" data-a="abyssLeaders"><i class="ab-frs-ic" aria-hidden="true">${IC(frs.length ? 'friends' : 'trophy')}</i>
        <b class="ab-frs-t">${frs.length ? $t('Друзья в Бездне') : $t('Лидеры Бездны')}</b>
        ${frs.length ? `<span class="ab-frs-a">${frs.slice(0, 4).map((x) => `<span class="ab-fr" title="${esc(x.nick)}"><i class="ab-fr-a">${ctx.playerAva(x)}</i><b><i>${STAR}</i>${x.stars}</b></span>`).join('')}${frs.length > 3 ? `<em class="n">+${frs.length - 3}</em>` : ''}${frs.length > 4 ? `<em class="w">+${frs.length - 4}</em>` : ''}</span>` : ''}
        <i class="ab-frs-go" aria-hidden="true">${CHEV_R}</i></button>`;
    // прошлая неделя (место в «Лидерах» той недели) и рекорд за всё время — строкой под сменой недели; последние сутки
    // недели отсчёт красный (.soon)
    const soon = v.endsAt - now() < DAY;
    const rec = recHtml(v);

    // Шапка — сама Бездна выбранного этажа во всю ширину окна (как на плитке: I–II — остров с провалом, III–IV — тот же провал
    // изнутри острова), низ картинки растворяется в окне; заголовок, звёзды недели, смена и Луна — под ней, на спокойном фоне, а не
    // поверх рисунка. На III–IV окно под шапкой темнее и с винным отливом (.ab-deep): спуск чувствуется без свечения.
    // Живая шапка (разбор 04.12.2026, Kling): ролик поверх той же картинки (heroLoop), в лёгком режиме и при «меньше
    // движения» — картинка. Дар Бездны на выбор (забег выиграл зал, а в итоге боя дар не взят) — над командой: без него в бой нельзя
    const deep = f >= 2;
    openSheet(`<div class="ab-hero${deep ? ' deep' : ''}">
        <i class="ab-art" aria-hidden="true">${heroImg(deep)}</i>
        <button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="ab-hcap">
          <div class="qt-head ab-head"><h2>${$t('Бездна')}</h2><button class="ab-qm" data-a="abyssHow" aria-label="${$t('Как устроена Бездна')}">?</button><span class="ab-tot" title="${$t('звёзд за неделю: {0} / {1}', v.stars, v.max)}"><i>${STAR}</i><b>${v.stars}</b><small>/${v.max}</small></span></div>
          <span class="qt-hsub ab-hsub">${IC('calendar')}<span><b>${$t('Новая Бездна каждую неделю')}</b><small${soon ? ' class="soon"' : ''}>${$t('смена через {0}', left)}</small></span></span>
          ${rec ? `<span class="ab-rec">${rec}</span>` : ''}
          ${moonHtml(moon)}
        </div>
      </div>
      <div class="ab-floors" role="tablist">${floors}</div>
      <div class="ab-fl-i d${f}"><div class="ab-fl-h"><b>${$t('Этаж {0}', ROMAN[f])}</b>${sealChip(F.seal)}</div>${chest}</div>
      <div class="qt-steps ab-rooms" role="radiogroup">${rooms}</div>
      <div class="ab-room">${halfTabs}${opp}${goals}${cbs}</div>
      ${run?.offer ? giftCards(run.offer, f, halves ? h : '') : first ? giftCards(first, f, halves ? h : '', { sel: fSel }) : ''}
      ${teamRow}
      ${friends}
      ${dock}`, 'special');
    S.abCur = { f, n: room.n, h: halves ? h : null };
    const sh = $('#overlay .sheet');
    sh?.classList.add('qt-sh', 'ab-sh');
    sh?.classList.toggle('ab-deep', deep);
    hsRestore();
    tut?.refresh?.();
  }

  async function start() {
    const v = S.abV;
    if (!v) return;
    const { f, F, room, halves, h, run } = cur(v);
    if (!room.open) return;
    let body;
    if (run) {
      // забег: только его зал, команда — его (слот серверу не нужен); дар не выбран — сначала дар
      if (run.offer || run.room !== room.n) return;
      body = { room: room.n, ...(halves ? { half: h } : {}) };
    } else {
      // новый забег — с первого зала этажа, команда — выбранный слот
      if (room.n !== F.rooms[0].n) return;
      const pick = teamPick(F.seal, room.slot?.[h]);
      if (!pick.team) return;
      const oth = halves ? runAt(F, 1 - h) : null;
      if (oth && pick.team.ids.some((id) => oth.ids.includes(id))) return;
      // дар перед 1-м залом: предложены — без выбранного в бой нельзя (кнопка и так погашена)
      const first = firstOf(F, f, halves ? h : 0, run, room), g = firstSel(first, f, halves ? h : 0);
      if (first && !g) return;
      body = { room: room.n, ...(halves ? { half: h } : {}), ...(hasSlots() ? { slot: pick.sel } : {}), ...(g ? { gift: g } : {}) };
      if (g) delete S.abFirst[`${f}.${halves ? h : 0}`]; // забег сбросят — выбор заново
    }
    S.abLast = body;
    if (!F.chest?.got) chestWarm();
    if (v.run?.gifts && room.n !== F.rooms[F.rooms.length - 1].n) giftWarm();
    winWarm();
    closeSheet();
    const b = await api('abyss/start', body);
    render();
    openBattle(b, true);
  }

  // ---------- бой ----------
  // имя соперницы в шапке боя: злодей — его имя, отряд — верс без слова «Отряд» (разбор 04.12.2026, пункт 6: оно занимало
  // полстроки, а что это отряд, и так видно по пяти картам)
  const title = (b) => {
    const A = b.abyss;
    return A?.kind === 'squad' ? S.VERSES[A.verse]?.name || b.opp?.name || '' : b.opp?.name || '';
  };
  // подпись под именем соперницы в шапке боя
  const subtitle = (b) => {
    const A = b.abyss;
    return `${$t('Бездна · этаж {0} · зал {1}', ROMAN[A.f], ((A.n - 1) % 3) + 1)}${A.parts > 1 ? ` · ${$t('половина {0}', A.h + 1)}` : ''}`;
  };
  // через сколько ходов главаря приём: 0 — в этот его ход (идёт сейчас)
  const dueIn = (c, Y) => {
    if (c.k === 'charge') return (c.every || 2) - (Y.charge || 0);
    if (!c.every) return null;
    const n = Y.n + 1; // следующий ход главаря
    if (n <= c.at) return c.at - Y.n;
    const r = (n - c.at) % c.every;
    return r === 0 ? 1 : c.every - r + 1;
  };
  // Полоса приёмов главаря под шапкой боя: значок, название и «через N» (у Стражей — сколько твоих ходов осталось на них,
  // в Ярости — сколько её ходов); главаря нет — приёмы погасли. Плюс «★ ещё N ходов» — сколько своих ходов до конца звезды
  // скорости, и накал (heat, %) — в бою с отрядом он есть, как на арене, а место под ним в шапке занято счётом ходов. Накал
  // идёт — его плашка первой (05.12.2026, хозяин игры выбрал «5»; края арены светятся — app.js, .ab-heat)
  function barHtml(st, b, heat = 0) {
    const A = b?.abyss, Y = st.abyss;
    if (!A || !Y) return '';
    const lead = Y.lead === null ? null : st.sides.B.units[Y.lead];
    const live = !!lead && lead.alive && st.sides.B.field.includes(lead.i);
    const chips = (A.cb || []).map((c) => {
      let t = '';
      if (c.k === 'guards') {
        const left = st.sides.B.units.filter((u) => u.sentry && u.alive).length;
        t = !left ? $t('выбиты') : Y.rage > 0 ? $t('Ярость · {0}', Y.rage) : $t('ещё {0}', Math.max(0, c.turns - (Y.a - (Y.gFrom || 0))));
      } else if (c.k === 'mirror' && c.every) {
        // доспех по расписанию (06.12.2026, пункт 1а): надет сейчас — «надет», иначе когда наденет; у отряда он и без главаря
        const up = st.sides.B.units.some((u) => u.alive && u.mirror > 0 && u.reflect > 0);
        const d = up ? null : dueIn(c, Y);
        t = up ? $t('надет') : !live && Y.boss ? $t('всё') : d === null ? '' : d <= 1 ? $t('в его ход') : $t('через {0}', d);
      } else if (['bond', 'mirror', 'thirst'].includes(c.k)) t = '';
      else if (!live) t = $t('всё');
      else {
        const d = dueIn(c, Y);
        t = d === null ? '' : d <= 1 ? $t('в его ход') : $t('через {0}', d);
      }
      const still = c.k === 'bond' || (c.k === 'mirror' && !Y.boss); // работают и без главаря
      const hot = (live || still) && c.k !== 'guards' && (t === $t('в его ход') || t === $t('надет'));
      return `<span class="ab-chip k-${c.k}${hot ? ' hot' : ''}${!live && !still ? ' off' : ''}" data-a="abyssTip" data-k="${c.k}" role="button" title="${esc(c.text)}">${cbIc(c.k)}<b>${esc(c.name)}</b>${t ? `<small>${t}</small>` : ''}</span>`;
    }).join('');
    // свой ход, идущий сейчас, — тоже в счёт (сервер: turns = Y.a + 1, если бой кончился в твой ход)
    const fastLeft = Math.max(0, (A.fast || 0) - (Y.a || 0));
    const fast = A.fast ? `<span class="ab-chip fast${fastLeft ? '' : ' off'}" data-a="abyssTip" data-k="fast" role="button"><i aria-hidden="true">${STAR}</i><small>${fastLeft ? $t('ещё {0} {1}', fastLeft, pl(fastLeft, 'ход', 'хода', 'ходов')) : $t('звезда скорости ушла')}</small></span>` : '';
    // третья звезда — «павших N/1» (разбор 04.12.2026, пункт 6): сколько твоих тянок уже упало, как сервер считает её в конце
    // боя (finishAbyss: упавшие к концу); больше предела — звезда ушла
    // павшие в прошлых залах забега (gone) — не в счёт, как на сервере
    const fallen = st.sides.A.units.filter((u) => !u.alive && !u.gone).length, safe = A.safe ?? 1;
    const keep = fallen <= safe;
    const safeChip = `<span class="ab-chip safe${keep ? '' : ' off'}" data-a="abyssTip" data-k="safe" role="button"><i aria-hidden="true">${STAR}</i><small>${keep ? $t('павших {0}/{1}', fallen, safe) : $t('звезда без потерь ушла')}</small></span>`;
    const hot = heat ? `<span class="ab-chip heat" data-a="abyssTip" data-k="heat" role="button"><i aria-hidden="true">${FLAME}</i><small>${$t('накал +{0}%', heat)}</small></span>` : '';
    return `${hot}${chips}${fast}${safeChip}`;
  }
  // отметки на карте: клеймо, чары, барьер, страж, ярость; у твоих — «+20%» Луны недели
  function badges(st, side, u) {
    if (!st.abyss || !u.alive) return '';
    let out = '';
    if (u.brand) out += `<span class="ab-bd brand">${$t('клеймо')}</span>`;
    if (u.thrall > 0) out += `<span class="ab-bd thrall">${$t('чары · {0}', u.thrall)}</span>`;
    if (u.barrier > 0) out += `<span class="ab-bd barrier">${BARRIER_IC}${fmt(u.barrier)}</span>`;
    if (u.sentry) out += `<span class="ab-bd sentry">${$t('страж')}</span>`;
    if (side === 'B' && u.mirror > 0 && u.reflect > 0) out += `<span class="ab-bd mirror">${$t('доспех')}</span>`; // Зеркальный доспех надет
    if (u.rageHp) out += `<span class="ab-bd rage">${$t('ярость')}</span>`;
    // Заряд копится: удар по подиуму — в его следующий ход (05.12.2026, хозяин игры выбрал «6»)
    const Y = st.abyss, ch = side === 'B' && Y.charge > 0 && Y.lead === u.i ? (S.battle?.abyss?.cb || []).find((c) => c.k === 'charge') : null;
    if (ch && Y.charge >= (ch.every || 2) - 1) out += `<span class="ab-bd charge">${$t('заряд')}</span>`;
    if (side === 'A' && u.moon) out += `<span class="q-vb ab-moon-b">+${Math.round(u.moon * 100)}%</span>`;
    return out;
  }
  // ---------- Чары: нить от главаря к зачарованной ----------
  // 06.12.2026, второй разбор тестера, пункт 6 (хозяин игры выбрал набор Claude): пока чары держатся — нить от главаря к её карте
  // (слой .ab-thr за картами: видна в просвете между рядами), карта — в лиловом свете с печатью-сердцем (unitCls → .ab-charmed);
  // бьёт своих — нить дёргается к цели (tug); вернулась, пала, ушла с подиума или главарь упал — нить рвётся (snap). Движения
  // только разовые; без «меньше движения» — без них. sync зовёт renderBattle после каждой отрисовки боя
  const SVGNS = 'http://www.w3.org/2000/svg';
  const THR = new Map(); // индекс зачарованной → нить (path)
  let thrSvg = null, thrFor = null, thrDrawn = new Set();
  const cardOf = (bat, s, i) => bat.querySelector(`.unit[data-s="${s}"][data-u="${i}"] .card`) || bat.querySelector(`.unit[data-s="${s}"][data-u="${i}"]`);
  // нить провисает дугой; концы — под картами (карты их закрывают)
  function thrD(bat, R, lead, i) {
    const a = cardOf(bat, 'B', lead)?.getBoundingClientRect(), b = cardOf(bat, 'A', i)?.getBoundingClientRect();
    if (!a?.width || !b?.width) return null;
    const x0 = a.left + a.width / 2 - R.left, y0 = a.top + a.height * 0.6 - R.top, x2 = b.left + b.width / 2 - R.left, y2 = b.top + b.height * 0.4 - R.top;
    const sag = Math.max(-36, Math.min(36, (x2 - x0) * 0.22)), f = (v) => v.toFixed(1);
    return `M${f(x0)} ${f(y0)} Q${f((x0 + x2) / 2 - sag)} ${f((y0 + y2) / 2 + Math.abs(sag) * 0.5)} ${f(x2)} ${f(y2)}`;
  }
  function snap(p) {
    if (fx.reduced || !p.isConnected) { p.remove(); return; }
    const L = p.getTotalLength() || 1;
    const a = p.animate([{ strokeDasharray: `${L / 2} 0 ${L}`, opacity: 1 }, { strokeDasharray: `${L * 0.34} ${L * 0.32} ${L}`, opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
    const done = () => p.remove();
    a.finished.then(done, done);
  }
  let thrSt = null; // последнее состояние боя, по которому тянули нити, — для пересчёта при смене размера окна
  function sync(st, host) {
    thrSt = st;
    const bat = host?.firstElementChild, Y = st?.abyss;
    const lead = Y && Y.lead !== undefined && Y.lead !== null ? st.sides.B.units[Y.lead] : null;
    const want = lead?.alive && st.status === 'active' ? st.sides.A.units.filter((u) => u.alive && u.thrall > 0 && st.sides.A.field.includes(u.i)) : [];
    if (!want.length && !THR.size) return;
    if (!bat) { THR.clear(); return; }
    if (thrFor !== S.battle?.id) { thrFor = S.battle?.id; thrDrawn = new Set(); }
    let svg = bat.querySelector(':scope > .ab-thr');
    if (!svg) { svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'ab-thr'); svg.setAttribute('aria-hidden', 'true'); bat.append(svg); }
    if (svg !== thrSvg) { thrSvg = svg; THR.clear(); } // поле пересобрано — нити заново, прорисованные — без прорисовки
    const R = svg.getBoundingClientRect(), keep = new Set();
    for (const u of want) {
      const d = thrD(bat, R, lead.i, u.i);
      if (!d) continue;
      keep.add(u.i);
      let p = THR.get(u.i);
      if (p) { if (p.getAttribute('d') !== d) p.setAttribute('d', d); continue; }
      p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('class', 'ab-thr-p');
      p.setAttribute('d', d);
      svg.append(p);
      THR.set(u.i, p);
      if (!thrDrawn.has(u.i) && !fx.reduced) { const L = p.getTotalLength() || 1; p.animate([{ strokeDasharray: `${L} ${L}`, strokeDashoffset: L }, { strokeDasharray: `${L} ${L}`, strokeDashoffset: 0 }], { duration: 480, easing: 'cubic-bezier(.3, .8, .3, 1)' }); }
      thrDrawn.add(u.i);
    }
    for (const [i, p] of [...THR]) if (!keep.has(i)) { THR.delete(i); thrDrawn.delete(i); snap(p); }
  }
  // зачарованная бьёт своих: нить дёргается в сторону цели
  function tug(i, ti) {
    const p = THR.get(i), bat = p?.ownerSVGElement?.parentElement;
    if (!p || !bat || fx.reduced) return;
    const a = cardOf(bat, 'A', i)?.getBoundingClientRect(), b = cardOf(bat, 'A', ti)?.getBoundingClientRect();
    const sx = a && b ? Math.sign(b.left - a.left) || 1 : 1;
    p.animate([{ transform: 'translate(0px, 0px)' }, { transform: `translate(${sx * 7}px, -3px)`, strokeWidth: '5px', offset: 0.3 }, { transform: 'translate(0px, 0px)' }], { duration: 380, easing: 'ease-out' });
  }
  addEventListener('resize', () => { if (THR.size && thrSt) sync(thrSt, document.querySelector('#battle .b-host')); }, { passive: true });
  // класс карты на подиуме: зачарованная — лиловая с печатью (skin.css, блок ABYSS09)
  const unitCls = (st, side, u) => (st.abyss && side === 'A' && u.alive && u.thrall > 0 ? 'ab-charmed' : '');

  // счётчики приёмов на время показа событий (как на сервере: ход главаря — в начале хода стороны B, ход игрока — его конец)
  function track(e, sh) {
    if (!sh.abyss) return;
    if (e.t === 'turn' && e.s === 'B') sh.abyss.n += 1;
    if (e.t === 'endturn' && e.s === 'A') sh.abyss.a += 1;
  }
  // событие приёма (t: 'cb'): подпись, что поменять в состоянии показа и короткий эффект у карты главаря
  function cbEvent(e, sh, { unitEl, bfx }) {
    const B = sh.sides.B, A = sh.sides.A, Y = sh.abyss || {};
    const lead = e.a !== undefined && e.a !== null ? B.units[e.a] : null;
    const nm = lead?.name || '';
    const C = (S.battle?.abyss?.cb || []).find((c) => c.k === e.k);
    const name = C?.name || '';
    // плашка приёма над картой главаря; onImpact — показать, что приём поменял (pending), сразу с плашкой
    const tag = (text) => (onImpact) => { const el = lead ? unitEl('B', lead.i) : null; if (el) bfx.skillTag(el, esc(nm), esc(text), false); onImpact?.(); return 700; };
    let caption = '', pending = null, effect = null, delay = 600;
    switch (e.k) {
      case 'brand':
        if (e.off) { const u = sh.sides[e.s].units[e.u]; pending = () => { delete u.brand; }; caption = $t('Клеймо снято: {0}', u?.name || ''); delay = 200; effect = null; break; }
        pending = () => { for (const i of e.targets || []) A.units[i].brand = 1; };
        caption = $t('{0}: «{1}» — у клеймёных «Ослепительно» на 90% реже, по ним — на 25% чаще', nm, name); effect = tag(name);
        break;
      case 'theft': {
        const took = e.took || [];
        pending = () => { for (const x of took) { const u = A.units[x.u]; if (x.k < 0) u.cd = S.roster.skills[u.role]?.cd || u.cd; else if (u.acd && S.roster.abilities?.[u.ab?.[x.k]]) u.acd[x.k] = S.roster.abilities[u.ab[x.k]].cd || 0; } };
        if (!took.length) { caption = $t('{0}: «{1}» — красть нечего', nm, name); effect = tag(name); break; }
        // 06.12.2026, второй разбор тестера, пункт 5: у кого украдено — по именам; навык каждой летит от её карты к главарю
        // (bfx.fly — медальон с её значком роли), на карте — «украден»
        const names = andList([...new Set(took.map((x) => x.u))].map((i) => genOf(A.units[i]?.name || '')));
        caption = took.length > 1 ? $t('{0} крадёт навыки у {1}', nm, names) : $t('{0} крадёт навык у {1}', nm, names);
        effect = (onImpact) => {
          const to = lead ? unitEl('B', lead.i) : null;
          if (to) bfx.skillTag(to, esc(nm), esc(name), false);
          const per = {};
          let end = 0;
          took.forEach((x, k) => {
            const from = unitEl('A', x.u), u = A.units[x.u], n = (per[x.u] = (per[x.u] || 0) + 1) - 1, delay = 160 + k * 110;
            if (!from) return;
            bfx.number(from, $t('украден'), 'info', { delay, dy: -20 * n });
            if (to && bfx.fly) end = Math.max(end, bfx.fly(from, to, ICON.role?.[u?.role] || '', { delay }));
          });
          onImpact?.();
          // подпись с именами — посередине, а она спрятана, пока видна плашка приёма (bfx.TAG_MS): шаг держится ещё ~1 с
          // после плашки, иначе следующее событие сменяло подпись раньше, чем её показывали
          return Math.max((bfx.TAG_MS || 1450) + 950, end + 80);
        };
        break;
      }
      case 'barrier':
        if (e.pop) { const u = sh.sides[e.s].units[e.u]; pending = () => { delete u.barrier; u.emb = true; }; caption = $t('Барьер разбит — {0} в Смущении на свой ход', u?.name || ''); effect = (onImpact) => { const el = unitEl(e.s, e.u); if (el) bfx.number(el, $t('барьер разбит'), 'info'); onImpact?.(); return 600; }; break; }
        if (e.barrier !== undefined) { pending = () => { if (lead) lead.barrier = e.barrier; }; caption = $t('{0}: «{1}» на {2}', nm, name, fmt(e.barrier)); effect = tag(name); break; }
        pending = () => { if (e.energy !== undefined) sh.energy.B = e.energy; }; delay = 0; effect = null;
        break;
      case 'charge':
        if (e.strike) { caption = $t('{0}: «{1}» — удар по всему подиуму', nm, name); effect = tag(name); pending = () => { Y.charge = 0; }; break; }
        pending = () => { Y.charge = e.lvl; }; caption = $t('{0} копит «{1}»', nm, name); effect = tag(name); delay = 450;
        break;
      case 'pest':
        if (e.off) { pending = () => { for (const i of e.off) { delete A.units[i].poison; } }; caption = $t('Лечение сняло Чуму'); delay = 300; break; }
        pending = () => { for (const i of e.targets || []) A.units[i].poison = Math.max(A.units[i].poison || 0, S.battle?.abyss?.cb?.find((c) => c.k === 'pest')?.turns || 3); };
        caption = $t('{0}: «{1}» — яд на подиум', nm, name); effect = tag(name);
        break;
      case 'doom': caption = $t('{0}: «{1}» — по {2}', nm, name, A.units[e.ti]?.name || ''); effect = tag(name); break;
      // доспех надет до следующего хода главаря (06.12.2026, пункт 1а; до этого — каждый ход, молча); старый сервер targets не шлёт
      case 'mirror':
        if (!e.targets?.length) { delay = 0; break; }
        pending = () => { for (const i of e.targets) { const u = B.units[i]; if (u) { u.reflect = e.n || 1; u.mirror = e.back || 1; } } };
        caption = $t('{0}: «{1}» — половина удара вернётся', nm || B.units[e.targets[0]]?.name || '', name); effect = tag(name);
        break;
      case 'thrall':
        if (e.off) { const u = A.units[e.u]; pending = () => { delete u.thrall; }; caption = $t('{0} вернулась к тебе', u?.name || ''); delay = 400; break; }
        if (e.strike) { caption = $t('{0} под Чарами бьёт своих', A.units[e.u]?.name || ''); delay = 200; effect = (onImpact) => { tug(e.u, e.ti); onImpact?.(); return 240; }; break; }
        pending = () => { const t = A.units[e.ti]; if (t) { t.thrall = e.turns; t.taunt = false; } };
        caption = $t('{0}: «{1}» — {2} бьёт своих', nm, name, A.units[e.ti]?.name || ''); effect = tag(name);
        break;
      case 'rage':
        if (e.on !== undefined) {
          // отсчёт приёма злодея (sh.trial.qTurns) app.js прибавил в начале хода по фазе до этого события, а сервер (queenMove)
          // смотрит её после: Ярость началась — ход идёт в счёт, кончилась при живых стражах — нет. Фаза — сразу (abyss.calm)
          const T = sh.trial, guards = B.units.some((u) => u.sentry && u.alive);
          if (e.on) { if (T && guards && !(Y.rage > 0)) T.qTurns += 1; Y.rage = Math.max(Y.rage || 0, 1); }
          else { if (T && guards && Y.rage > 0) T.qTurns = Math.max(0, T.qTurns - 1); Y.rage = 0; Y.gFrom = Y.a; }
          pending = () => { if (lead) { lead.hp = e.hp; lead.maxHp = e.maxHp; lead.rageHp = e.on ? 1 : 0; if (!e.on) delete lead.rageHp; } }; caption = e.on ? $t('Стражи устояли — {0} в Ярости', nm) : $t('Ярость {0} прошла', nm); effect = e.on ? tag($t('Ярость')) : null; break; }
        pending = () => { if (e.energy !== undefined) sh.energy.B = e.energy; Y.rage = e.left; }; delay = 0;
        break;
      default: delay = 0;
    }
    return { caption, pending, effect, delay };
  }

  // ---------- итог боя ----------
  // сундук этажа: награда — из настроек этажа (в выданном вместо pick уже picks); картинки ждём не дольше 1,5 с
  async function chestScene(f, got) {
    const F = S.abV?.floors?.[f], rw = F?.chest?.reward || got || {};
    await Promise.race([chestWarm(), new Promise((ok) => setTimeout(ok, 1500))]);
    await fx.chestOpen({ art: CHEST_ART, icon: rewardBadges(rw)[0].ic, text: ctx.rewardSummary(rw), label: $t('Сундук этажа {0}', ROMAN[f]),
      cheer: $t('Все {0} звёзд этажа!', F?.chest?.need || 9) });
  }

  // итог боя — сразу в лист (S.abV), не дожидаясь нового запроса: по нему итог решает, куда ведёт «Дальше». Лист потом всё
  // равно перечитывается (abyssBack, abyssNext, open). Забег (A.run) — и после поражения: Харизма, павшие, повтор или сброс
  function applyResult(A) {
    const v = S.abV, F = v?.floors?.[A.f], R = F?.rooms.find((x) => x.n === A.n);
    if (!R || A.stale) return;
    const W = A.run;
    if (W && F.runs) {
      F.runs[F.runs.length > 1 ? A.h || 0 : 0] = W.next || W.again
        ? { room: W.room, ids: W.ids, captain: W.captain, hp: W.hp, gifts: W.gifts || [], offer: W.offer || null, tries: W.tries || 0 } : null;
      // забег прошёл зал — следующий открыт им (на IV этаже звёзды зала — общие у половин, их может ещё не быть)
      if (W.next) { const nx = F.rooms.find((x) => x.n === W.room); if (nx) nx.open = true; }
    }
    if (A.room === undefined) return;
    R.stars = A.room;
    // половины IV этажа: маски с сервера; у сброшенной (её тянки бились здесь) — пусто
    if (A.halves && R.halves) R.halves = A.halves.map((m, i) => (m ? { ...(R.halves[i] || {}), m } : null));
    if (A.room) { const nx = v.floors.flatMap((x) => x.rooms).find((x) => x.n === A.n + 1); if (nx) nx.open = true; }
    F.stars = F.rooms.reduce((s, x) => s + bits(x.stars), 0);
    if (A.chest) F.chest.got = true;
    if (A.total !== undefined) v.stars = A.total;
  }
  // куда ведёт «Дальше»: забег прошёл зал — его следующий зал (Дар Бездны выбирают тут же, в итоге; не выбрал — он ждёт в
  // листе); этаж пройден или боя без забега — goalAfter
  function nextOf(A) {
    if (!S.abV || A.stale) return null;
    const W = A.run;
    if (W?.next) return { f: A.f, n: W.room, h: A.parts > 1 ? A.h || 0 : null, label: $t('Зал {0}', roomK(W.room)) };
    return goalAfter(A);
  }
  // следующая цель после этажа: идущий забег (другой половины этого этажа — первым), иначе первый зал ближайшего этажа, где
  // взяты не все звёзды: другая половина этого этажа, этажи после него по кругу, этот же — последним
  function goalAfter(A) {
    const v = S.abV, L = v.floors.length, here = v.floors[A.f];
    const order = Array.from({ length: L }, (_, i) => v.floors[(A.f + 1 + i) % L]); // этот этаж — последним
    const two = (F) => F.rooms[0].parts.length > 1;
    const lbl = (F, n, h) => `${F.f === A.f ? $t('Зал {0}', roomK(n)) : $t('Этаж {0} · зал {1}', ROMAN[F.f], roomK(n))}${h !== null ? ` · ${$t('половина {0}', h + 1)}` : ''}`;
    for (const F of [here, ...order]) {
      const i = (F.runs || []).findIndex(Boolean);
      if (i >= 0) { const h = F.runs.length > 1 ? i : null; return { f: F.f, n: F.runs[i].room, h, label: lbl(F, F.runs[i].room, h) }; }
    }
    const cands = two(here) ? [[here, 1 - (A.h || 0)]] : [];
    for (const F of order) {
      if (F === here) cands.push([F, two(F) ? A.h || 0 : null]);
      else cands.push(...(two(F) ? [[F, 0], [F, 1]] : [[F, null]]));
    }
    for (const [F, h] of cands) {
      if (!F.rooms[0].open) continue;
      if (h === null ? F.stars >= 9 : !F.rooms.some((r) => bits(r.halves?.[h]?.m || 0) < 3)) continue;
      return { f: F.f, n: F.rooms[0].n, h, label: lbl(F, F.rooms[0].n, h) };
    }
    return null;
  }
  // кнопки итога: одна главная во всю ширину и ряд второстепенных под ней. Забег: проиграл — «Ещё раз» (тот же зал с Харизмой
  // при входе в него, команда забега, сразу бой); пали все пять в первом зале — «К залу 1» (забег — заново); прошёл зал — «Дальше» к его следующему залу;
  // прошёл этаж — «Дальше» к следующей цели. Сыграть пройденный зал снова — только «Начать этаж заново» в листе, поэтому
  // «Ещё раз» после победы больше нет. Бой прошлой недели — только лист и арена
  function resultBtns(A, win) {
    const W = A.run;
    const sec = (a, t) => `<button class="btn" data-a="${a}">${t}</button>`;
    // sub — вторая строка главной кнопки: «Дальше» крупно, куда — под ним (разбор итога 04.12.2026)
    const main = (a, t, extra = '', sub = '') => `<button class="btn primary ux-slash ux-hot${sub ? ' ab-go2' : ''}" data-a="${a}"${extra}><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
    const at = (f, n, h) => ` data-f="${f}" data-n="${n}" data-h="${h ?? ''}"`;
    const back = sec('abyssBack', $t('К Бездне')), arena = sec('battleClose', $t('На арену'));
    const h = A.parts > 1 ? A.h || 0 : null;
    let top, row = [back, arena];
    if (A.stale) { top = main('abyssBack', $t('К Бездне')); row = [arena]; }
    else if (W?.again) top = main('abyssAgain', $t('Ещё раз'), at(A.f, A.n, h));
    else if (W?.reset) top = main('abyssNext', $t('К залу {0}', 1), at(A.f, W.room, h));
    else {
      const nx = win ? nextOf(A) : null;
      if (nx) top = main('abyssNext', $t('Дальше'), at(nx.f, nx.n, nx.h), esc(nx.label));
      else { top = main('abyssBack', $t('К Бездне')); row = [arena]; }
    }
    return `<div class="ab-rs-go">${top}<div class="btns">${row.join('')}</div></div>`;
  }
  // забег в итоге (05.12.2026): что дальше и Харизма команды после боя («Передышка» уже прибавлена); пройден — коротко
  function rrHtml(A) {
    const W = A.run;
    if (!W || A.stale) return '';
    const two = A.parts > 1;
    if (W.done) return `<div class="ab-rr done"><b class="ab-rr-h">${two ? $t('Половина этажа пройдена') : $t('Этаж пройден')}</b><small>${$t('Забег окончен — команда этажа снова свободна')}</small></div>`;
    if (W.reset) return `<div class="ab-rr reset"><b class="ab-rr-h">${$t('Пали все пять')}</b><small>${$t('Забег этажа начнётся с зала 1, взятые звёзды остаются')}</small></div>`;
    const head = W.next ? $t('Дальше — зал {0}', roomK(W.room)) : $t('Повтор зала {0}', roomK(W.room));
    const sub = W.next ? (W.rest ? $t('Передышка: выжившим +{0}% Харизмы', Math.round(W.rest * 100)) : '') : $t('Харизма и павшие — как при входе в зал');
    // пали все не в первом зале — забег не сбрасывается (11.12.2026): как начать этаж с первого зала, если с этой Харизмой не выйдет
    const out = W.again && W.wiped ? `<small>${$t('С первого зала — «Начать этаж заново» в Бездне')}</small>` : '';
    return `<div class="ab-rr ${W.next ? 'next' : 'again'}"><b class="ab-rr-h">${head}</b>${sub ? `<small class="ab-rr-rest">${sub}</small>` : ''}${out}
      <div class="qt-pors ab-rr-p">${W.ids.map((id, i) => por(id, { cap: id === W.captain, hp: W.hp[i] })).join('')}</div></div>`;
  }
  // дар выбран в итоге: карточки остаются на месте (выбранная — с галочкой, две другие гаснут), высота окна не меняется;
  // «Тёмный родник» и «Возвращение» действуют сразу — Харизма команды в итоге из ответа сервера (в просмотре — как была)
  function gotGift(box, el, d) {
    box.classList.remove('busy');
    box.classList.add('done');
    for (const c of box.querySelectorAll('.ab-gc-c')) {
      c.disabled = true;
      c.classList.add(c === el ? 'got' : 'off');
    }
    el.insertAdjacentHTML('beforeend', `<i class="ab-gc-ok" aria-hidden="true">${CHECK_SVG2}</i>`);
    const sub = box.querySelector('.ab-gc-h small');
    if (sub) sub.textContent = $t('Дар взят');
    if (S.abDemo) return;
    const F = S.abV?.floors?.[Number(d.f)], run = F && runAt(F, d.h === '' || d.h === undefined ? 0 : Number(d.h));
    const row = box.closest('.ab-res')?.querySelector('.ab-rr-p');
    if (run && row) row.innerHTML = run.ids.map((id, i) => por(id, { cap: id === run.captain, hp: run.hp[i] })).join('');
  }

  // Итог боя. Разбор 04.12.2026 (хозяин игры прислал тело итога: «давай вот эту часть визуально улучшим»): под шапкой —
  // карточка зала: медальон этажа цветом глубины, «Зал N» и что с новыми звёздами (вместо строки «Новых звёзд нет — награда
  // только за новые»); три звезды боя медалями — звезда в гнезде, условие теми же словами, что «Звёзды зала» в листе, и фишка:
  // выполнено или нет и сколько было; новая — с меткой и вспышкой один раз; не выполнено, но звезда у зала уже была — «уже
  // есть». IV этаж — строка половин и звёзд зала (вместо строки-пояснения). Ниже — награды (с пропуском, как на арене),
  // сундук этажа карточкой с наградами, полосы «Звёзды недели» и «Сундук этажа» (с того, что было до боя) и кнопки.
  // Стили — блок ABYSS06 в конце skin.css; вечных анимаций нет
  async function result(r, demo = false) {
    const A = r.abyss, win = r.win;
    S.abDemo = demo; // просмотр (demoResult ниже): «Ещё раз» в нём только закрывает окно
    applyResult(A);
    // взяты все звёзды этажа — сначала сцена сундука, потом итог (как сундук подиума на арене); «меньше движения» — сразу итог
    if (A.chest && !fx.reduced) await chestScene(A.chest.f, A.chest.got);
    sfx?.(win ? 'win' : 'lose');
    // лист (S.abV) может не прийти: бой продолжен после перезапуска игры — тогда без полосы этажа, условия звёзд — из боя
    const v = S.abV, F = v?.floors?.[A.f], R = F?.rooms?.find((x) => x.n === A.n), B = S.battle?.abyss;
    const two = !!A.halves || (R?.parts?.length || 1) > 1; // IV этаж: у зала две половины, A.h — какая (у остальных 0)
    const h = A.h || 0, k = ((A.n - 1) % 3) + 1;
    const reason = win ? (two ? $t('Половина взята') : $t('Зал взят')) : r.reason === 'time' ? $t('Твои ходы кончились') : r.reason === 'surrender' ? $t('Бой окончен досрочно') : $t('Соперницы оказались сильнее');
    const mask = A.mask || 0, fresh = A.fresh || 0, nNew = bits(fresh);
    // звёзды зала (на IV этаже — половины) после боя: звезда, не взятая в этом бою, могла быть взята раньше
    const keep = two ? A.halves?.[h] || 0 : A.room || 0;
    const fast = F?.fast ?? B?.fast ?? 0, safe = F?.safe ?? B?.safe ?? v?.safe ?? 1;

    const status = !win ? (R ? stars(R.stars) : '')
      : A.stale ? `<em class="ab-hall-new none">${$t('прошлая неделя')}</em>`
        : nNew ? `<em class="ab-hall-new"><i aria-hidden="true">${STAR}</i>+${nNew} ${pl(nNew, 'новая', 'новые', 'новых')}</em>`
          : `<em class="ab-hall-new none">${$t('новых звёзд нет')}</em>`;
    const head = `<div class="ab-hall-h"><i class="ab-hall-fl" aria-hidden="true">${ROMAN[A.f]}</i>
        <span class="ab-hall-t"><b>${$t('Зал {0}', k)}${two ? ` · ${$t('половина {0}', h + 1)}` : ''}</b><small>${$t('Бездна · этаж {0}', ROMAN[A.f])}</small></span>${status}</div>`;
    const goal = (bit, i, text, val) => {
      const ok = mask & bit, nw = fresh & bit, held = !ok && keep & bit;
      return `<div class="ab-rg${ok ? ' ok' : ' miss'}${nw ? ' new' : ''}${held ? ' held' : ''}" role="listitem" style="--k:${i}">
          ${nw ? `<em class="ab-rg-tag">${$t('новая')}</em>` : held ? `<em class="ab-rg-tag">${$t('уже есть')}</em>` : ''}
          <i class="ab-rg-st" aria-hidden="true">${STAR}</i><span class="ab-rg-t">${text}</span>
          <span class="ab-rg-v"><i role="img" aria-label="${ok ? $t('выполнено') : $t('не выполнено')}">${ok ? CHECK_SVG2 : CROSS}</i>${val}</span></div>`;
    };
    const goals = win ? `<div class="ab-rgs" role="list" aria-label="${$t('Звёзды боя')}">
        ${goal(1, 0, $t('победа'), '')}
        ${goal(2, 1, $t('не дольше {0} {1}', fast, pl(fast, 'твоего хода', 'твоих ходов', 'твоих ходов')), esc(`${A.turns} ${pl(A.turns, 'ход', 'хода', 'ходов')}`))}
        ${goal(4, 2, safe ? $t('упало не больше {0}', safe) : $t('без потерь'), $t('упало {0}', A.fallen))}
      </div>` : '';
    // IV этаж: звёзды обеих половин и зала — у зала те, что взяты в обеих
    const halves = win && A.halves ? `<div class="ab-rh">
        ${A.halves.map((m, i) => `<span class="ab-rh-i${i === h ? ' on' : ''}"><small>${$t('Половина {0}', i + 1)}</small>${stars(m, 'xs')}</span>`).join('')}
        <span class="ab-rh-i room"><small>${$t('Звёзды зала')}</small>${stars(A.room, 'xs')}</span></div>` : '';
    const reset = A.reset !== undefined && A.reset !== null
      ? `<div class="ab-hall-warn">${$t('Эти тянки бились в половине {0}: её звёзды сброшены — пройди её другой командой.', A.reset + 1)}</div>` : '';
    const card = `<div class="ab-hall d${A.f}${win ? '' : ' loss'}">${head}${goals}${halves}${reset}</div>`;

    const tile = (ic, n, t, kk) => `<div class="rs-tile" style="--k:${kk}"><i>${ic}</i><b><span class="pl">+</span>${n}</b><small>${t}</small></div>`;
    const tiles = [
      r.essence ? [ICON.essence, r.essence, $t('эссенция')] : null,
      r.iskry ? [RWS(r.iskry), fmt(r.iskry), pl(r.iskry, 'искра', 'искры', 'искр')] : null,
      r.xp ? [`<img src="/visuals/icons/level.webp?v=1" alt="">`, r.xp, $t('опыт')] : null,
      r.pass ? [`<img src="/visuals/icons/crown-premium.webp?v=1" alt="">`, r.pass, $t('пропуск')] : null, // очки пропуска — как на арене
    ].filter(Boolean).map((x, i) => tile(...x, i)).join('');
    // опыт и очки пропуска — только за первую победу в зале за неделю (13.12.2026, game/abyss.js finishAbyss): повторная победа
    // и поражение без них — строка вместо пустого места; бой прошлой недели объясняет своя строка ниже
    const gain = r.noReward ? `<div class="small muted rs-none">${$t('Сданный бой — без наград')}</div>` : tiles ? `<div class="rs-gain ab-rs-gain">${tiles}</div>`
      : !A.stale ? `<div class="small muted rs-none">${$t('Опыт и очки пропуска — за первую победу в зале за неделю')}</div>` : '';
    // сундук этажа — награда из настроек этажа значками (в выданном вместо pick уже picks); листа нет — текстом
    const chRw = A.chest && F?.chest?.reward ? chestBadges(F.chest.reward) : '';
    const chest = A.chest ? `<div class="ab-chest got ab-rs-chest">
        <i class="ab-ch-ic" aria-hidden="true">${IC('chest-abyss')}</i>
        <span class="ab-ch-t"><b>${$t('Сундук этажа {0}', ROMAN[A.chest.f])}</b>${chRw ? '' : `<small>${esc(ctx.rewardSummary(A.chest.got || {}))}</small>`}</span>
        ${chRw ? `<span class="ab-ch-rw">${chRw}</span>` : ''}</div>` : '';
    const titles = (r.titles || (r.title ? [r.title] : [])).map((t) => `<div class="qt-firstwin"><b>${$t('Новый титул')}</b><span>«${esc(t)}»</span></div>`).join('');
    const stale = A.stale ? `<div class="small muted ab-rs-n">${$t('Бой начат на прошлой неделе — звёзды той недели уже закрыты.')}</div>` : '';

    // полосы: звёзды недели и сундук этажа — с того, что было до боя (рост — один раз, .rs-bar); бой прошлой недели — без них
    // still — за бой полоса не выросла: роста нет, и кадры на пустую анимацию не тратим (замер ×4, 04.12.2026)
    const meter = (ic, label, a, b, max, done) => `<div class="ab-mt${done ? ' done' : ''}"><i class="ab-mt-ic" aria-hidden="true">${ic}</i><span class="ab-mt-l">${label}</span>
        <span class="rs-bar ab-mt-bar${Math.min(a, max) === Math.min(b, max) ? ' still' : ''}"><i style="--p0:${(Math.min(a, max) / max).toFixed(3)};--p1:${(Math.min(b, max) / max).toFixed(3)}"></i></span>
        <b class="ab-mt-n">${done ? `<i class="ab-mt-ok" aria-hidden="true">${CHECK_SVG2}</i>` : ''}${Math.min(b, max)}<small>/${max}</small></b></div>`;
    const meters = A.stale ? '' : [
      A.total !== undefined ? meter(STAR, $t('Звёзды недели'), A.was ?? A.total, A.total, A.max, A.total >= A.max)
        : v ? meter(STAR, $t('Звёзды недели'), v.stars, v.stars, v.max, v.stars >= v.max) : '',
      F && !A.chest ? meter(IC('chest-abyss'), $t('Сундук этажа {0}', ROMAN[A.f]), Math.max(0, F.stars - nNew), F.stars, F.chest.need, F.chest.got) : '',
    ].join('');

    // Дар Бездны — сразу под карточкой зала, над командой забега (05.12.2026): выбор — первое, что нужно после победы
    const W = A.run;
    const gift = win && !A.stale && W?.next && W.offer?.length ? giftCards(W.offer, A.f, two ? h : '') : '';
    openSheet(`<div class="result rs ${win ? 'win' : 'loss'} qt-res ab-res">
      ${resultHero(win, reason, win ? WIN_ART : '')}
      ${card}${stale}${gift}${rrHtml(A)}
      ${gain}${chest}${titles}
      ${meters ? `<div class="ab-mts">${meters}</div>` : ''}
      ${resultBtns(A, win)}
    </div>`);
    if (win && fresh) fx.celebrate('#8f6bff');
    tut?.emit?.('result');
    // подсказки — ещё раз, когда итог встал: он въезжает снизу, а проверка после 'result' идёт через 0,7 с — на слабом
    // телефоне окно в это время ещё за краем, и подсказка про Дар ждала прокрутки (стенд, 06.12.2026)
    if (gift) Promise.all(($('#overlay .sheet')?.getAnimations?.() || []).map((a) => a.finished)).then(() => tut?.refresh?.(), () => {});
  }

  // Просмотр итога без боя (?scene=abyss-result&k=…, app.js): kept — победа, а все звёзды зала уже были (снимок хозяина игры
  // 04.12.2026), new — две новые звезды, part — звезда скорости не взята, held — не взята, но у зала уже была, loss —
  // поражение, half — половина IV этажа, chest — последняя звезда этажа (сначала сцена сундука), stale — бой прошлой недели;
  // забег (05.12.2026): run — зал пройден, дальше следующий и Дар Бездны, again — поражение, повтор зала (wiped — пали все пять не
  // в первом зале: зал заново с Харизмой при входе, 11.12.2026), reset — пали все пять в первом зале,
  // done — этаж пройден. Лист читается как обычно (api('abyss')), ничего не начисляется и не уходит на сервер; «Ещё раз» в
  // просмотре только закрывает окно (S.abDemo), «Дальше» и «К залу 1» открывают лист, дар в run выбирается только на экране
  async function demoResult(k = 'kept') {
    S.abV = await api('abyss');
    const v = S.abV, f = k === 'half' ? 3 : 2, F = v.floors[f], R = F.rooms[k === 'chest' || k === 'done' ? 2 : k === 'half' ? 0 : 1];
    const h = R.parts.length > 1 ? 0 : undefined;
    S.abLast = { room: R.n, half: h ?? null, slot: S.abSlot ?? 0 };
    const A = { n: R.n, h, f, kind: R.parts[h || 0]?.kind || 'squad', parts: R.parts.length };
    // маска боя, новые звёзды, звёзды зала после боя, ходы, павшие; held — звезда скорости в бою не взята, но у зала уже была
    const W = { kept: [7, 0, 7, 2, 0], new: [7, 6, 7, 4, 0], part: [5, 5, 5, (F.fast || 6) + 3, 1], held: [5, 0, 7, (F.fast || 6) + 3, 0], half: [7, 2, 3, 5, 0], chest: [7, 4, 7, 3, 1], stale: [7, 0, 0, 3, 0],
      run: [7, 2, 7, 4, 1], done: [5, 0, 7, (F.fast || 6) + 2, 0] }[k];
    const win = !!W;
    // забег: команда — основная, Харизма после боя выдуманная (у павших 0)
    const T = S.me.team || { ids: [], captain: null }, run = (hp, o) => ({ room: R.n, ids: T.ids, captain: T.captain, hp: T.ids.map((_, i) => hp[i] ?? 1), gifts: [], offer: null, tries: 0, ...o });
    // дары на выбор — названия и тексты из листа (v.run.gifts — все дары Бездны), как их пришлёт итог настоящего боя
    const offer = ['charm', 'crit', 'revive'].map((id) => (v.run?.gifts || []).find((g) => g.id === id) || { id, name: id, text: '' });
    const RUN = { run: run([1, 0.62, 0.35, 0, 0.8], { next: true, rest: v.run?.rest || 0, room: R.n + 1, offer }),
      again: run([0.4, 0, 0.25, 0, 0.7], { again: true, tries: 1 }), wiped: run([0.8, 0.55, 0, 1, 0.6], { again: true, wiped: true, tries: 2 }),
      reset: { reset: true, room: F.rooms[0].n }, done: { done: true } }[k];
    if (RUN) A.run = RUN;
    const r = { win, reason: k === 'again' ? 'time' : 'ko', xp: win ? 20 : 10, pass: win ? 20 : 10, essence: 0, iskry: 0, abyss: A };
    if (win) {
      const [mask, fresh, room, turns, fallen] = W, n = bits(fresh);
      Object.assign(A, { mask, turns, fallen });
      if (k === 'stale') A.stale = true;
      else {
        Object.assign(A, { fresh, room, was: v.stars, total: Math.min(v.max, v.stars + n), max: v.max });
        // лист — как до такого боя: у зала звёзды без новых, у этажа — их сумма, сундук не взят, пока звёзд этажа не хватит
        // (иначе полоса сундука показала бы «взят» при 8 из 9 — на стенде звёзды залов настоящие, а бой выдуманный)
        R.stars = room & ~fresh;
        // сундук этого этажа добирает только вариант chest: в остальных у других залов звёзды срезаются, пока новых не станет
        // мало до сундука (на стенде этаж бывает полным — и «new» показывал «9/9 ✓» без сундука)
        const sum = () => F.rooms.reduce((s, x) => s + bits(x.stars), 0);
        if (k !== 'chest') for (const x of F.rooms) { if (sum() + n < F.chest.need) break; if (x !== R) x.stars = 0; }
        F.stars = sum();
        if (F.stars + n < F.chest.need) F.chest.got = false;
      }
      if (k === 'half') A.halves = [7, 3];
      if (k === 'chest') A.chest = { f, got: F.chest.reward };
      r.essence = (F.perStar?.essence || 0) * n;
      r.iskry = (F.perStar?.iskry || 0) * n;
    }
    await result(r, true);
  }

  const handlers = {
    abyssOpen: () => open(),
    abyssFloor: (d) => { const f = Number(d.f); if (S.abF === f) return; S.abF = f; S.abRoom = null; S.abHalf = null; haptic('soft'); renderSheet(); },
    // зал строкой листа или «К залу N» из полосы (там же половина — data-h)
    abyssRoom: (d) => {
      const n = Number(d.n), h = d.h === undefined || d.h === '' ? null : Number(d.h);
      if (S.abRoom === n && (h === null || S.abHalf === h)) return;
      S.abRoom = n; S.abHalf = h; haptic('soft'); renderSheet();
    },
    abyssHalf: (d) => { S.abHalf = Number(d.h); haptic('soft'); renderSheet(); },
    abyssSlot: (d) => { S.abSlot = Number(d.i); haptic('soft'); renderSheet(); },
    abyssGo: () => start(),
    // Дар Бездны — один из предложенных после пройденного зала забега; лист — из ответа сервера (как у запроса abyss). В итоге
    // боя выбор остаётся на месте (gotGift), в листе — лист заново; в просмотре итога (S.abDemo) на сервер ничего не уходит
    abyssGift: async (d, el) => {
      // перед 1-м залом — только выбор на листе (уйдёт с «В бой»)
      if (d.pre) {
        S.abFirst = { ...(S.abFirst || {}), [`${d.f}.${d.h === '' || d.h === undefined ? 0 : d.h}`]: d.g };
        haptic('soft');
        renderSheet();
        return;
      }
      const box = el.closest('.ab-gc');
      if (!box || box.classList.contains('busy') || box.classList.contains('done')) return;
      box.classList.add('busy');
      el.classList.add('pick'); // нажатая — не гаснет, пока ждём ответ
      const name = el.querySelector('b')?.textContent || '';
      const inRes = !!el.closest('.ab-res');
      if (!(inRes && S.abDemo)) {
        try {
          S.abV = await api('abyss/gift', { f: Number(d.f), ...(d.h === '' || d.h === undefined ? {} : { h: Number(d.h) }), gift: d.g });
        } catch { box.classList.remove('busy'); el.classList.remove('pick'); return; }
      }
      haptic('medium');
      rewardToast($t('Дар Бездны: «{0}»', name), '', 'toast-team');
      if (inRes) gotGift(box, el, d);
      else renderSheet();
    },
    // «Начать этаж заново»: первое нажатие — вопрос на той же кнопке (4 с), второе — забег этажа сброшен, лист — на его зале 1
    abyssReset: async (d, el) => {
      const sp = el.querySelector('span');
      if (!el.classList.contains('arm')) {
        el.classList.add('arm');
        sp.textContent = $t('Нажми ещё раз — забег начнётся с зала 1');
        haptic('medium');
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.classList.remove('arm'); sp.textContent = $t('Начать этаж заново'); }, 4000);
        return;
      }
      clearTimeout(el._t);
      el.disabled = true;
      const f = Number(d.f);
      try { S.abV = await api('abyss/reset', { f, ...(d.h === '' || d.h === undefined ? {} : { h: Number(d.h) }) }); } catch { el.disabled = false; return; }
      Object.assign(S, { abF: f, abRoom: S.abV.floors[f]?.rooms[0].n ?? null, abSlot: null });
      haptic('soft');
      renderSheet();
    },
    // нажатие на значок в полосе боя — что это, плашкой под полосой: на узком экране у значков нет названий, а title телефон
    // не показывает. Только что приём делает — не «что брать». Второе нажатие на тот же значок, нажатие мимо (оно дальше не
    // идёт: плашку закрыли, а не выбрали тянку под ней) или 6 с — плашка уходит
    abyssTip: (d, el) => {
      const root = el.closest('.battle'), bar = el.closest('.ab-bar');
      if (!root || !bar) return;
      const old = root.querySelector('.ab-tip');
      old?._off();
      if (old?.dataset.k === d.k) return;
      const A = S.battle?.abyss;
      const safe = A?.safe ?? 1;
      const c = d.k === 'fast'
        ? A?.fast && { name: $t('Звезда скорости'), text: $t('Звезда зала — за победу не дольше {0} {1}', A.fast, pl(A.fast, 'твоего хода', 'твоих ходов', 'твоих ходов')) }
        : d.k === 'safe' ? A && { name: $t('Звезда без потерь'), text: $t('Звезда зала — за победу, в которой упало не больше {0} {1}', safe, pl(safe, 'твоей тянки', 'твоих тянок', 'твоих тянок')) }
        : d.k === 'heat' ? S.roster.battle?.heat && { name: $t('Накал'), text: $t('С {0}-го хода боя урон обеих сторон растёт на {1}% за ход', S.roster.battle.heat.from, Math.round(S.roster.battle.heat.step * 100)) }
        : (A?.cb || []).find((x) => x.k === d.k);
      if (!c) return;
      const tip = document.createElement('div');
      tip.className = 'ab-tip';
      tip.dataset.k = d.k;
      tip.setAttribute('role', 'status');
      // на узком экране у значков в полосе нет названий — в плашке значок крупно рядом с названием
      tip.innerHTML = `${d.k === 'fast' || d.k === 'safe' ? `<i class="ab-tip-st" aria-hidden="true">${STAR}</i>` : d.k === 'heat' ? `<i class="ab-tip-st heat" aria-hidden="true">${FLAME}</i>` : cbIc(d.k, 'lg')}<span><b>${esc(c.name)}</b><span>${esc(c.text || '')}</span></span>`;
      tip.style.top = `${bar.offsetTop + bar.offsetHeight + 6}px`;
      root.append(tip);
      haptic('soft');
      const eat = (e) => { e.stopPropagation(); e.preventDefault(); };
      const away = (e) => {
        if (e.target.closest?.('.ab-chip')) return;
        tip._off();
        document.addEventListener('click', eat, { capture: true, once: true });
        setTimeout(() => document.removeEventListener('click', eat, true), 400);
      };
      const t = setTimeout(() => tip._off(), 6000);
      tip._off = () => { clearTimeout(t); document.removeEventListener('pointerdown', away, true); tip.remove(); };
      setTimeout(() => { if (tip.isConnected) document.addEventListener('pointerdown', away, true); });
    },
    // собрать команду под печать этажа в свободный слот и сразу выбрать её
    abyssBuild: async (d) => {
      const bt = buildFor(d.k, d.m ? Number(d.m) : 5);
      if (!bt) return;
      await api('team/slot', { slot: Number(d.i), ids: bt.ids, captain: bt.captain });
      S.abSlot = Number(d.i);
      rewardToast($t('Команда под печать собрана'), '', 'toast-team');
      renderSheet();
    },
    // «Команды» из листа — страница команд с «‹ К Бездне» наверху (S.abBack — куда вернуться; разбор 04.12.2026, пункт 7);
    // уход с неё вкладкой меню или на другую вкладку коллекции метку снимает (H.tab, colTab в app.js)
    abyssTeams: (d) => {
      const back = S.abCur ? { ...S.abCur } : { f: S.abF, n: S.abRoom, h: S.abHalf };
      closeSheet();
      S.teamSlot = d.i === '' ? mainSlot() : Number(d.i);
      S.abBack = back;
      S.tab = 'collection'; S.colTab = 'team';
      render();
    },
    // «‹ К Бездне» — лист на том же этаже, зале и половине, с командой, которую правил (откроет её, если подходит под печать)
    abyssReturn: () => {
      const b = S.abBack || {};
      S.abBack = null;
      S.tab = 'arena';
      render();
      haptic('soft');
      open({ ...b, slot: hasSlots() ? S.teamSlot ?? null : null });
    },
    abyssHow: () => { haptic('soft'); howSheet(); },
    // «Показать, что где» в окне «?» (06.12.2026): окно уезжает к листу — обход листа начинается, когда лист снова наверху
    // (sheetBack зовёт go в конце ухода: по часам обход на медленном кадре не начинался вовсе); лист не дождался под окном —
    // собирается заново, и обход сразу
    abyssTour: () => {
      haptic('soft');
      const go = () => tut?.tour?.('abyssTour');
      if (!ctx.sheetBack?.(go)) { renderSheet(); go(); }
    },
    // заставка недели → лист
    abyssDive: () => { haptic('soft'); renderSheet(); },
    // Луна недели → баннер её верса (whereBanner: вкладка круток, баннер верса)
    abyssMoon: (d) => { closeSheet(); ctx.whereBanner?.(d.v); },
    // друзья в Бездне → «Лидеры» → «Бездна» (разбор 04.12.2026, пункт 12)
    abyssLeaders: () => ctx.openLeaderboard?.('abyss'),
    // «Ещё раз» из итога: тот же зал и половина, команда забега — сразу бой, без листа (как «Ещё раз» Испытаний); зал — с кнопки
    // (бой могли продолжить после перезапуска игры — тогда S.abLast нет)
    abyssAgain: async (d) => {
      const body = d?.n ? { room: Number(d.n), ...(d.h === '' || d.h === undefined ? {} : { half: Number(d.h) }) } : S.abLast;
      if (!body) return;
      closeSheet(); tut?.emit?.('resultClosed');
      if (S.abDemo) { S.abDemo = false; return; } // просмотр итога (?scene=abyss-result) — без боя
      winWarm();
      S.abLast = body;
      const b = await api('abyss/start', body);
      openBattle(b, true);
    },
    // «Дальше» из итога: лист на следующей цели (другая половина зала или следующий зал) — соперницу и команду под неё игрок
    // видит там: у половин IV этажа команды не должны пересекаться, у другого этажа своя печать
    abyssNext: async (d) => {
      closeSheet(); closeBattle(); tut?.emit?.('resultClosed');
      Object.assign(S, { abF: Number(d.f), abRoom: Number(d.n), abHalf: d.h === '' || d.h === undefined ? null : Number(d.h), abSlot: null });
      S.abV = await api('abyss');
      setTimeout(renderSheet, 350);
    },
    // из итога боя — снова лист (на том же зале: S.abF / S.abRoom помнятся)
    abyssBack: async () => {
      closeSheet(); closeBattle();
      const keep = { f: S.abF, n: S.abRoom, h: S.abHalf };
      S.abV = await api('abyss');
      Object.assign(S, { abF: keep.f, abRoom: keep.n, abHalf: keep.h });
      setTimeout(renderSheet, 350);
    },
  };

  // «‹ К Бездне» над командой, открытой из листа («Команды» — abyssTeams, S.abBack — куда вернуться; разбор 04.12.2026, пункт 7).
  // Ушли со страницы команд вкладкой меню или на другую вкладку коллекции — метку снимаем (forgetBack из H.tab и colTab в app.js)
  const backBtn = () => (S.abBack ? `<button class="tm-ret" data-a="abyssReturn">‹ ${$t('К Бездне')}</button>` : '');
  const forgetBack = () => { S.abBack = null; };
  return { on, plate, open, renderSheet, subtitle, title, barHtml, badges, unitCls, sync, track, cbEvent, calm, result, demoResult, dismiss, backBtn, forgetBack, handlers };
}
