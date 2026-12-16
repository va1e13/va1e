// Вещи для карт (гильдии, часть «в», docs/gildii.md §7): гнёзда по бокам карты в карточке тянки, выбор вещи прямо в
// карточке, вкладка «Вещи» в коллекции. Сервер — server/game/items.js; числа — S.roster.items (нет поля — старый
// сервер — ничего не показываем), что есть у игрока — S.me.items, что надето — S.me.cards[id].it.
// Обработчики и поля состояния — с приставкой it (имена общие на всю игру: test/handlers.test.js).
import { $t } from '/i18n.js';

// Значки вещей — картинки Nano Banana Pro (19.11.2026, хозяин игры: «нарисуй для +4 +7 и +10 разные и подходящие по стилю
// и чтобы не были похожи на те что сейчас используются на статах»): у вида три рисунка — +4 бронза, +7 серебро с жемчугом и
// сиреневыми камнями, +10 золото с розовыми сердцами и искрами (visuals/items/<вид>-<качество>.webp, 192 px; исходник и нарезка —
// E:\uwu-trial\scenes\guild-shop). Туфли — каблук, а не пуанты (пуанты — значок Грации), накидка — плащ с капюшоном, а не
// платье (платье — Стиль). До этого — один SVG из кода на вид в цвете качества.
const IMG = (k, q) => `<img src="/visuals/items/${k}-${Math.min(3, Math.max(1, Number(q) || 1))}.webp?v=2" alt="" width="192" height="192" decoding="async" draggable="false">`;
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M12 5.5v13M5.5 12h13"/></svg>';
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" d="M5.5 12.5l4.5 4.5 8.5-9.5"/></svg>';

export function createItems(ctx) {
  const { S, api, esc, toast, render, openSheet, closeSheet, ICON, reopenCard, feedback, haptic, sfx, avatarHtml } = ctx;

  const cfg = () => S.roster?.items || null;
  // вещи показываются, если сервер их умеет и этому игроку они открыты (закрытый тест: me.features.items === false)
  const on = () => !!cfg() && !!S.me?.items && S.me?.features?.items !== false;
  const kinds = () => Object.keys(cfg().kinds);
  const NAME = { ear: () => $t('Серьги'), cape: () => $t('Накидка'), neck: () => $t('Ожерелье'), shoes: () => $t('Туфли') };
  // crit — шанс «Ослепительно» (туфли): в тесных местах — «Крит», как в тексте навыка Звезды («шанс крита +20%»)
  const STAT = { charm: () => $t('Шарм'), style: () => $t('Стиль'), charisma: () => $t('Харизма'), grace: () => $t('Грация'), crit: () => $t('Крит') };
  const kindName = (k) => (NAME[k] ? NAME[k]() : esc(k));
  const statOf = (k) => cfg().kinds[k]?.stat;
  const statName = (k) => { const s = statOf(k); return STAT[s] ? STAT[s]() : ''; };
  // полное название — там, где есть место (окно вещи)
  const statFull = (k) => (statOf(k) === 'crit' ? $t('Шанс «Ослепительно»') : statName(k));
  const pctText = (q) => `+${Math.round((cfg().pct[q - 1] || 0) * 100)}%`;
  const slotsOf = (c) => (c && cfg()?.slots?.[c.rarity]) || 0;
  const free = (k, q) => S.me.items?.free?.[k]?.[q - 1] || 0;
  const have = (k, q) => S.me.items?.have?.[k]?.[q - 1] || 0;
  // надетое на карту — в порядке видов: [[вид, качество], …]
  const wornOf = (e) => (e?.it ? kinds().filter((k) => e.it[k]).map((k) => [k, e.it[k]]) : []);
  // вес вещей карты в показанной силе — как на сервере (cards.js itemWeight)
  const weight = (it) => {
    const C = cfg();
    if (!C || !it) return 1;
    let s = 0;
    for (const k of Object.keys(C.kinds)) if (it[k]) s += (C.pct[it[k] - 1] || 0) * (C.rating?.[C.kinds[k].stat] || 0);
    return 1 + s;
  };
  const icon = (k, q) => `<i class="ux-it-ic ux-q${q}">${IMG(k, q)}</i>`;

  // ---- карточка тянки: гнёзда по бокам от карты (Mythic — по два, Legendary — по одному, Epic — одно справа)
  function railsHtml(id) {
    const c = S.CARDS[id], e = S.me.cards[id], n = slotsOf(c);
    if (!on() || !e?.unlocked || !n) return '';
    const worn = wornOf(e);
    const sock = (i) => {
      const w = worn[i];
      const cls = `${S.itSlot?.card === id && S.itSlot.i === i ? ' sel' : ''}${S.itFresh?.card === id && w && S.itFresh.kind === w[0] ? ' fresh' : ''}`;
      return w
        ? `<button class="ux-it-s on ux-q${w[1]}${cls}" style="--k:${i}" data-a="itSlot" data-id="${id}" data-i="${i}" aria-label="${kindName(w[0])} ${pctText(w[1])}">${IMG(w[0], w[1])}<b>${pctText(w[1])}</b></button>`
        : `<button class="ux-it-s${cls}" style="--k:${i}" data-a="itSlot" data-id="${id}" data-i="${i}" aria-label="${$t('Надеть вещь')}">${PLUS}</button>`;
    };
    const left = n >= 4 ? [0, 1] : n >= 2 ? [0] : [];
    const right = n >= 4 ? [2, 3] : n >= 2 ? [1] : [0];
    return `${left.length ? `<div class="ux-it-rail l">${left.map(sock).join('')}</div>` : ''}<div class="ux-it-rail r">${right.map(sock).join('')}</div>`;
  }

  // ---- выбор вещи: панель под картой, пока выбрано гнездо. Сетка «вид × качество», в клетке — сколько свободно
  function pickerHtml(id) {
    const sl = S.itSlot;
    if (!on() || !sl || sl.card !== id) return '';
    const e = S.me.cards[id];
    const cur = wornOf(e)[sl.i] || null;
    const head = cur
      ? `<span>${icon(cur[0], cur[1])}</span><div class="grow"><b>${kindName(cur[0])}</b><small>${statName(cur[0])} ${pctText(cur[1])}</small></div><button class="btn ux-it-off" data-a="itOff" data-id="${id}" data-k="${cur[0]}">${$t('Снять')}</button>`
      : `<div class="grow"><b>${$t('Пустое гнездо')}</b><small>${$t('вещей одного вида на тянке — одна')}</small></div>`;
    const rows = kinds().map((k) => `<div class="ux-it-row"><span><b>${kindName(k)}</b><small>${statName(k)}</small></span>${cfg().pct.map((_, qi) => {
      const q = qi + 1, f = free(k, q), mine = e.it?.[k] === q;
      return `<button class="ux-it-c ux-q${q}${mine ? ' mine' : ''}" data-a="itWear" data-id="${id}" data-k="${k}" data-q="${q}"${f && !mine ? '' : ' disabled'}${mine ? ` aria-label="${kindName(k)} ${pctText(q)} — ${$t('надето')}"` : ''}>${IMG(k, q)}<b>${pctText(q)}</b><small>${f ? `×${f}` : '—'}</small>${mine ? `<i class="ux-it-tick">${TICK}</i>` : ''}</button>`;
    }).join('')}</div>`).join('');
    return `<div class="ux-it-pick${S.itKeep ? ' keep' : ''}">
      <div class="ux-it-ph">${head}<button class="ux-it-x" data-a="itClose" aria-label="${$t('Закрыть')}">${ICON.close}</button></div>
      ${S.me.items.n ? rows : `<p class="ux-it-none">${$t('Вещей пока нет. Их добывают в гильдии.')}</p>`}
    </div>`;
  }

  // метка на плитке характеристики, которую подняла вещь: значок вещи в углу
  function statMark(id, stat) {
    const e = S.me.cards[id];
    if (!on() || !e?.plus?.[stat]) return '';
    const w = wornOf(e).find(([k]) => statOf(k) === stat);
    return w ? `<i class="ux-it-mark ux-q${w[1]}">${IMG(w[0], w[1])}</i>` : '';
  }

  // туфли дают шанс «Ослепительно» — плитки с таким числом в карточке нет: метка встаёт в ряд значков под картой
  function badgeHtml(id) {
    const e = S.me.cards[id];
    if (!on() || !e?.it) return '';
    return wornOf(e).filter(([k]) => statOf(k) === 'crit').map(([k, q]) => `<span class="ux-it-chip ux-q${q}">${IMG(k, q)}${statName(k)} ${pctText(q)}</span>`).join('');
  }

  // ---- вкладка «Вещи» в коллекции
  // Вкладка «Вещи» (оформление 19.11.2026, хозяин игры: «и этот раздел давай оформим также красиво тогда» — после магазина
  // гильдии): шапка-картинка «Гардероб тянок» (visuals/items-hero.webp, Nano Banana Pro, как шапка Перековки: текст слева на
  // затемнении), под ней гнёзда по редкостям значками; «Мои вещи» — ряд на вид: слева вид и его характеристика со значком,
  // справа три качества бархатными ячейками (вещь крупно в свечении цвета качества, «+4%», сколько, «надето N»), где три
  // свободные одинаковые — метка «сшить»; правила — строкой под рядами. «Надето» — тянки с вещами фишками («+4%» у вещи),
  // пусто — проводница и «Надеть вещь» (лучшая свободная — сразу к выбору тянки)
  const RAR_IC = (r) => `<img src="/visuals/icons/rarity-${r}.webp?v=1" alt="" width="160" height="160" decoding="async">`;
  const STAT_IMG = { charm: 'stat-charm', style: 'stat-style', charisma: 'stat-charisma' };
  const statIc = (k) => (STAT_IMG[statOf(k)] ? `<img src="/visuals/icons/${STAT_IMG[statOf(k)]}.webp?v=1" alt="" width="160" height="160" decoding="async">` : '');
  // лучшая свободная вещь — для «Надеть вещь» в пустом «Надето»
  const bestFree = () => { for (let q = cfg().pct.length; q >= 1; q--) for (const k of kinds()) if (free(k, q) > 0) return [k, q]; return null; };
  function page() {
    const m = S.me, C = cfg();
    const slots = Object.entries(C.slots).map(([r, n]) => `<div class="ux-it-sl" style="--badge:var(--r-${r})"><b>${esc(S.roster.rarity[r]?.label || r)}</b><span>${RAR_IC(r)}<i aria-label="${$t('гнёзд: {0}', n)}">${Array.from({ length: n }, () => '<em></em>').join('')}</i></span></div>`).join('');
    const cell = (k, q) => {
      const h = have(k, q), f = free(k, q), w = h - f, sew = q < C.pct.length && f >= C.sew;
      return `<button class="ux-it-cell ux-q${q}${h ? '' : ' none'}${sew ? ' sew' : ''}" data-a="itInfo" data-k="${k}" data-q="${q}" aria-label="${kindName(k)} ${pctText(q)}: ${h}">
        <span class="ux-it-ci">${IMG(k, q)}</span><b>${pctText(q)}</b><small>${h ? `×${h}` : '—'}</small>${w > 0 ? `<em class="ux-it-cw">${$t('надето {0}', w)}</em>` : ''}${sew ? `<i class="ux-it-csew">${$t('сшить')}</i>` : ''}</button>`;
    };
    // у ряда с надетыми — место снизу под метку «надето N» (без :has — правило проекта)
    const rows = kinds().map((k) => `<div class="ux-it-krow${C.pct.some((_, qi) => have(k, qi + 1) > free(k, qi + 1)) ? ' w' : ''}"><div class="ux-it-kname"><b>${kindName(k)}</b><small>${statIc(k)}${statName(k)}</small></div>
      <div class="ux-it-cells">${C.pct.map((_, qi) => cell(k, qi + 1)).join('')}</div></div>`).join('');
    const worn = S.roster.cards.filter((c) => m.cards[c.id]?.it).sort((a, b) => (m.cards[b.id].stats?.beauty || 0) - (m.cards[a.id].stats?.beauty || 0));
    const best = bestFree();
    const list = worn.length
      ? worn.map((c) => `<button class="ux-it-on" data-a="card" data-id="${c.id}"><span class="ux-it-ava">${avatarHtml(c.id)}</span><div class="grow"><b>${esc(c.name)}</b><small>${RAR_IC(c.rarity)}${esc(S.roster.rarity[c.rarity].label)} · ${$t('гнёзд {0} из {1}', wornOf(m.cards[c.id]).length, slotsOf(c))}</small>
          <span class="ux-it-chips">${wornOf(m.cards[c.id]).map(([k, q]) => `<span class="ux-it-wc ux-q${q}">${IMG(k, q)}<b>${pctText(q)}</b></span>`).join('')}</span></div></button>`).join('')
      : `<div class="ux-it-empty"><img src="/visuals/mascot-empty-still.webp?v=1" alt="" width="512" height="468" decoding="async"><b>${$t('Пока ничего не надето')}</b>
          <p>${$t('Вещи надеваются на тянок Epic и выше — гнёзда стоят по бокам от карты.')}</p>
          ${best ? `<button class="btn primary ux-it-ego" data-a="itWearPick" data-k="${best[0]}" data-q="${best[1]}">${IMG(best[0], best[1])}<span>${$t('Надеть вещь')}</span></button>` : ''}</div>`;
    return `<div class="ux-it-hero"><h2>${$t('Вещи для тянок')}</h2><p>${$t('Каждая прибавляет одну характеристику тянке, на которую надета')}</p>
        <span class="ux-it-hn">${$t('всего: {0}', m.items.n)}</span></div>
      <div class="ux-it-sls"><small>${$t('Гнёзд у тянки')}</small><div class="ux-it-slr">${slots}</div></div>
      <div class="panel ux-it-bag"><h3>${$t('Мои вещи')}</h3>${rows}
        <p class="ux-it-rule"><span><i class="ux-it-csew">${$t('сшить')}</i>${$t('три одинаковые свободные → одна получше')}</span><span>${$t('Вещей одного вида на тянке — одна')}</span></p></div>
      <div class="panel ux-it-worn"><h3>${$t('Надето')}${worn.length ? `<em class="ux-it-n">${worn.length}</em>` : ''}</h3>${list}</div>`;
  }

  // Продать свободные за жетоны гильдии (19.11.2026, вторая пачка магазина гильдии, п. 9): цена — GUILD.shop.sell по качеству;
  // ×1 или все свободные, через подтверждение. Только если жетоны есть в игре (сервер умеет, битвы гильдий открыты игроку)
  const GT = '<img class="ux-it-gt" src="/visuals/icons/gtoken.webp?v=2" alt="" width="160" height="160">';
  const sellPrice = (q) => S.roster?.guild?.shop?.sell?.[q - 1] || 0;
  const sellOn = (q) => sellPrice(q) > 0 && S.me?.features?.gwar !== false;
  function sellHtml(k, q, f) {
    if (!sellOn(q) || f < 1) return '';
    return `<div class="ux-it-sellbox"><small>${$t('Продать за жетоны гильдии')}</small>
      <div class="ux-it-sellr"><span>${GT}<b>${sellPrice(q)}</b>${$t('за штуку')}</span>
        <button class="btn" data-a="itSellAsk" data-k="${k}" data-q="${q}" data-n="1">×1</button>${f > 1 ? `<button class="btn" data-a="itSellAsk" data-k="${k}" data-q="${q}" data-n="${f}">${$t('все · {0}', f)}</button>` : ''}</div>
      <small class="ux-it-sellh">${$t('Надетые не продаются')}</small></div>`;
  }
  function sellAsk(k, q, n) {
    const total = n * sellPrice(q);
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Продать?')}</h2>
      <div class="ux-it-ihero ux-q${q}"><span class="ux-it-ibig">${IMG(k, q)}</span><div class="grow"><b>${kindName(k)} ${pctText(q)} ×${n}</b><small>${$t('за жетоны гильдии')}</small></div></div>
      <p class="ux-it-istop ux-it-sellt">${GT}<b>+${total}</b><span>${$t('жетонов гильдии')}</span></p>
      <button class="btn primary block" data-a="itSell" data-k="${k}" data-q="${q}" data-n="${n}">${$t('Продать')}</button>
      <button class="btn block ux-it-later" data-a="itInfo" data-k="${k}" data-q="${q}">${$t('Отмена')}</button>`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-it-sh');
  }

  // окно вещи: сколько их, на ком надеты, сшить три в одну
  function openInfo(k, q) {
    const C = cfg(), h = have(k, q), f = free(k, q), top = q >= C.pct.length;
    const who = S.roster.cards.filter((c) => S.me.cards[c.id]?.it?.[k] === q);
    const sew = top ? `<p class="ux-it-istop">${$t('Лучшее качество — сшивать дальше некуда.')}</p>`
      : `<div class="ux-it-sew2"><span class="ux-it-s3 ux-q${q}">${IMG(k, q)}<b>×${C.sew}</b></span><i aria-hidden="true">→</i><span class="ux-it-s1 ux-q${q + 1}">${IMG(k, q + 1)}</span></div>
        ${f >= C.sew ? `<button class="btn primary block" data-a="itSew" data-k="${k}" data-q="${q}"><span>${$t('Сшить три в одну {0}', pctText(q + 1))}</span></button>`
    : `<p class="ux-it-istop">${$t('Нужны три свободные — есть {0}', f)}</p>`}`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${kindName(k)} ${pctText(q)}</h2>
      <div class="ux-it-ihero ux-q${q}"><span class="ux-it-ibig">${IMG(k, q)}</span><div class="grow"><b>${statIc(k)}${statFull(k)} ${pctText(q)}</b><small>${$t('тянке, на которую надета')}</small></div></div>
      <div class="ux-it-nums"><span><b>${h}</b>${$t('всего')}</span><span><b>${f}</b>${$t('свободно')}</span><span><b>${h - f}</b>${$t('надето')}</span></div>
      ${who.length ? `<p class="ux-it-who">${$t('Надеты на: {0}', who.map((c) => esc(c.name)).join(', '))}</p>` : ''}
      ${f > 0 ? `<button class="btn primary block ux-it-wbtn" data-a="itWearPick" data-k="${k}" data-q="${q}">${$t('Надеть на тянку')}</button>` : ''}
      <div class="ux-it-sewbox"><small>${$t('Сшить')}</small>${sew}</div>
      ${sellHtml(k, q, f)}`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-it-sh'); // крестик 40 px, кнопки 44 px
  }

  // «Надеть на тянку» (19.11.2026, разбор магазина гильдии, п. 9: после покупки — «Надеть», сразу к выбору тянки; то же —
  // в окне вещи): открытые тянки Epic и выше; можно — если такой вид на ней уже надет (новая встанет вместо) или есть свободное
  // гнездо; та же вещь того же качества уже на ней или гнёзда заняты другими видами — строка погашена (снять вещь — в карточке
  // тянки). Первыми — те, кому можно, по Красоте.
  function openWearPick(k, q) {
    const m = S.me;
    const rows = S.roster.cards.filter((c) => m.cards[c.id]?.unlocked && slotsOf(c) > 0).map((c) => {
      const e = m.cards[c.id], worn = wornOf(e), same = e.it?.[k] || 0;
      return { c, e, worn, same, ok: same ? same !== q : worn.length < slotsOf(c) };
    }).sort((a, b) => (b.ok - a.ok) || ((b.e.stats?.beauty || 0) - (a.e.stats?.beauty || 0)));
    const row = ({ c, worn, same, ok }) => `<button class="ux-it-wp" data-a="itWearOn" data-id="${c.id}" data-k="${k}" data-q="${q}"${ok && free(k, q) > 0 ? '' : ' disabled'}>
        <span class="ux-it-ava">${avatarHtml(c.id)}</span><div class="grow"><b>${esc(c.name)}</b><small>${esc(S.roster.rarity[c.rarity]?.label || c.rarity)} · ${same === q ? $t('уже надета') : same ? $t('заменит {0}', pctText(same)) : ok ? $t('гнёзд свободно: {0}', slotsOf(c) - worn.length) : $t('гнёзда заняты')}</small></div>
        <span class="ux-it-set">${worn.map(([wk, wq]) => icon(wk, wq)).join('')}</span></button>`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('На какую тянку?')}</h2>
      <div class="ux-it-info">${icon(k, q)}<div class="grow"><b>${kindName(k)} ${pctText(q)}</b><small>${statFull(k)} ${pctText(q)} · ${$t('свободно: {0}', free(k, q))}</small></div></div>
      ${rows.length ? `<div class="ux-it-wps">${rows.map(row).join('')}</div>` : `<p class="ux-it-none">${$t('Вещи надеваются на тянок Epic и выше — открой такую.')}</p>`}`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh'); // крестик 40 px
  }
  // что нужно магазину гильдии (guild-war.js): характеристика, сколько у игрока, сшивание, гнёзда по редкостям
  const meta = (k, q) => ({ kind: kindName(k), stat: statOf(k), statName: statName(k), statFull: statFull(k), pct: pctText(q),
    have: have(k, q), free: free(k, q), sew: cfg().sew, next: q < cfg().pct.length ? pctText(q + 1) : null, slots: cfg().slots });

  let busy = false;
  const act = async (name, body, done) => {
    if (busy) return;
    busy = true;
    try { const r = await api(name, body); done(r); } catch {} finally { busy = false; }
  };
  // вещь надета или снята: карточка перерисовывается на месте, числа характеристик «докручиваются»
  function redraw(id, before, fresh) {
    S.itSlot = null;
    S.itFresh = fresh ? { card: id, kind: fresh } : null;
    reopenCard(id);
    S.itFresh = null;
    if (before) feedback(before);
    render();
  }

  const handlers = {
    // нажали гнездо: открыть выбор под картой (повторное нажатие — закрыть)
    itSlot: (d) => {
      const i = Number(d.i), was = S.itSlot?.card === d.id;
      S.itSlot = was && S.itSlot.i === i ? null : { card: d.id, i };
      haptic('soft');
      S.itKeep = was && !!S.itSlot;
      reopenCard(d.id);
      S.itKeep = false;
      if (S.itSlot) document.querySelector('.sheet .ux-it-pick')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    itClose: () => { const id = S.itSlot?.card; S.itSlot = null; if (id) reopenCard(id); },
    itWear: (d) => {
      const id = d.id, e = S.me.cards[id], q = Number(d.q);
      if (!e) return;
      const cur = S.itSlot?.card === id ? wornOf(e)[S.itSlot.i] : null;
      const body = { card: id, kind: d.k, q };
      // гнездо занято вещью другого вида, а выбранного вида на тянке нет — новая встаёт на её место
      if (cur && cur[0] !== d.k && !e.it?.[d.k]) body.off = cur[0];
      const before = { ...e.stats };
      act('item/wear', body, () => { sfx('flip'); haptic('medium'); redraw(id, before, d.k); });
    },
    itOff: (d) => act('item/off', { card: d.id, kind: d.k }, () => { sfx('tap'); haptic('soft'); redraw(d.id, null, null); toast($t('Вещь снята')); }),
    itInfo: (d) => openInfo(d.k, Number(d.q)),
    itWearPick: (d) => openWearPick(d.k, Number(d.q)),
    itSellAsk: (d) => sellAsk(d.k, Number(d.q), Number(d.n)),
    // продано: жетоны — в профиле (me.gtok), окно вещи — заново, с новыми числами
    itSell: (d) => {
      const q = Number(d.q), n = Number(d.n);
      act('guild/shop/sell', { kind: d.k, q, n }, (r) => { sfx('coin'); haptic('medium'); toast($t('Продано: +{0} жетонов гильдии', r.sold.tokens)); render(); openInfo(d.k, q); });
    },
    // надеть с выбора тянки: окно закрывается, Красота тянки — в строке «Надето»
    itWearOn: (d) => {
      const id = d.id, c = S.roster.cards.find((x) => x.id === id);
      act('item/wear', { card: id, kind: d.k, q: Number(d.q) }, () => { sfx('flip'); haptic('medium'); closeSheet?.(); render(); toast($t('Надето: {0}', c ? esc(c.name) : '')); });
    },
    itSew: (d) => {
      const q = Number(d.q);
      act('item/sew', { kind: d.k, q }, () => { sfx('reward'); haptic('medium'); toast($t('Сшито: {0} {1}', kindName(d.k), pctText(q + 1))); render(); openInfo(d.k, free(d.k, q) >= cfg().sew ? q : q + 1); });
    },
  };

  // карточку открыли заново (не перерисовали): выбор гнезда с прошлого раза не остаётся
  const reset = () => { S.itSlot = null; S.itFresh = null; S.itKeep = false; };

  // icon и label — значок вещи в цвете качества и её подпись («Серьги +7%»): лавка гильдии и награды (guild-war.js)
  return { on, slotsOf, railsHtml, pickerHtml, statMark, badgeHtml, page, weight, reset, handlers, icon, meta, wear: openWearPick, label: (k, q) => `${kindName(k)} ${pctText(q)}` };
}
