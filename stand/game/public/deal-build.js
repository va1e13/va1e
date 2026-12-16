// Акция-конструктор «Собери свою акцию» (10.12.2026). Хозяин игры прислал ролик-макет: «давай сделаем новую акцию такого
// формата только оформи красиво погень в нано банане про на анлимитед» — в карточке акции четыре награды, каждая со своей ценой;
// убрал награду — цена стала ниже; дешевле наименьшей цены акция не бывает. Потом: «оформление необязательно в точности с видео
// которое я давал сделай свое красивое в стиле бота» — награды в карточке теперь игральные карты: карта в наборе лежит лицом
// вверх (награда, число, цена, розовая отметка), нажал — карта переворачивается рубашкой вверх («не в наборе»), нажал
// ещё раз — возвращается. Под картами — «твой набор» значками игры, «по отдельности» и цена.
// Сервер — набор STARS_PACKS с parts (server/config.js, game/deal-parts.js): в ответе магазина у набора parts (id, цена,
// выгода и награда каждой части), min и prices — цена каждого варианта выбора (звёзды, рубли, доллары), так что карточка
// считает всё сама, без запроса на каждое нажатие.
// Здесь: карточка (card), выбор игрока (S.bdOff — убранные части по набору, живёт, пока открыта игра), набор «из оставленных
// частей» для окон оплаты и подарка (eff — как partsPack на сервере) и поле parts для запросов покупки (args).
// Обработчики и поля состояния — с приставкой bd (имена общие на всю игру: test/handlers.test.js). Стили — блок BUILD10 в
// skin.css, сразу за DEAL20; вечных анимаций нет: карта переворачивается один раз на нажатие (в .lite и при «меньше движения»
// — сразу, без поворота).
import { $t } from '/i18n.js';

const V = 2; // версия картинок акции (шапка, награды на картах): перерисовал — подними
const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.6 8.4 3 3 5.8-6.6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

export function createDealBuild(ctx) {
  const { S, esc, fmt, pl, IC, toast } = ctx;
  const last = {}; // чем карточка набора была нарисована в последний раз: { p, o } — нажатие по карте перерисовывает её итог

  // убранные части набора (только те, что в нём есть) и оставленные
  const offOf = (p) => (S.bdOff?.[p.id] || []).filter((id) => p.parts.some((x) => x.id === id));
  const keptOf = (p) => { const off = offOf(p); return p.parts.filter((x) => !off.includes(x.id)); };

  // Набор из оставленных частей — то же, что partsPack на сервере: цена — из его таблицы (prices), награды и выгода — суммой.
  // С ним работают кнопка цены, окно «Как оплатить?», окна подарка и сцена покупки. У набора без частей — он сам
  function eff(p) {
    if (!p?.parts) return p;
    const kept = keptOf(p), sel = kept.map((x) => x.id);
    const sum = (k) => kept.reduce((s, x) => s + (x[k] || 0), 0);
    const [stars, rub, usd] = p.prices?.[sel.join('.')] || [Math.max(p.min || 0, sum('stars')), p.rub, p.usd];
    const pk = kept.find((x) => x.pick);
    return { ...p, stars, rub, usd, iskry: sum('iskry'), ticketsVerse: sum('ticketsVerse'), essence: sum('essence'), value: sum('value'),
      pick: pk ? pk.pick : null, picks: pk ? pk.picks || 1 : 0, sel, whole: kept.length === p.parts.length };
  }
  // поле запроса покупки (stars/invoice, stars/dev-buy, pay/create): какие части оставлены; у набора без частей — ничего
  const args = (p) => (p?.parts ? { parts: p.sel || keptOf(p).map((x) => x.id) } : {});

  // вид награды (цвет карты — data-k в skin.css) и значок игры для «твоего набора»
  const kindOf = (x) => (x.pick ? 'pick' : x.iskry ? 'iskry' : x.ticketsVerse ? 'tick' : 'ess');
  const ICONS = { pick: () => IC('mythic-heart'), iskry: () => IC('iskry'), tick: () => IC('ticket-verse'), ess: () => IC('essence') };
  // что на карте: число, подпись и слова для aria
  function face(x) {
    if (x.pick) { const rl = S.roster.rarity[x.pick.rarity]?.label || ''; return { n: `×${x.picks || 1}`, l: $t('{0} на выбор', rl), a: `${x.picks || 1} ${$t('{0} на выбор', rl)}` }; }
    if (x.iskry) return { n: fmt(x.iskry), l: pl(x.iskry, 'искра', 'искры', 'искр'), a: `${fmt(x.iskry)} ${pl(x.iskry, 'искра', 'искры', 'искр')}` };
    if (x.ticketsVerse) return { n: fmt(x.ticketsVerse), l: $t('круток баннера'), a: `${fmt(x.ticketsVerse)} ${$t('круток баннера')}` };
    return { n: fmt(x.essence || 0), l: $t('эссенции'), a: `${fmt(x.essence || 0)} ${$t('эссенции')}` };
  }
  // звезда цены — star-gold.webp, а не глиф тушью (она на тёмных плашках); функцией: IC в app.js объявлен ниже места, где создаётся модуль
  const star = () => `<span class="bd-st" aria-hidden="true">${IC('star-gold')}</span>`;
  // «выгоднее наборов ×N»: целое, когда выгода рядом с целым (×5,07 → ×5); иначе — одна цифра после запятой, вниз (×4,69 → ×4,6)
  function xText(e, bestRate) {
    if (!(e.value > 0 && e.stars > 0 && bestRate > 0)) return '';
    const x = e.value / e.stars / bestRate, r = Math.round(x);
    if (x < 1.5) return '';
    return Math.abs(x - r) < 0.15 ? String(r) : (Math.floor(x * 10) / 10).toLocaleString(ctx.locale?.() || 'ru-RU');
  }
  const aria = (x, gone) => (gone ? $t('{0} — не в наборе. Нажми, чтобы вернуть', face(x).a) : $t('{0} — в наборе. Нажми, чтобы убрать', face(x).a));

  // карта награды: две стороны в одной кнопке — лицо (в наборе) и рубашка (не в наборе); .off поворачивает её
  function cardHtml(p, x, gone) {
    const f = face(x), src = `/visuals/stars/${esc(p.id)}-${esc(x.id)}.webp?v=${V}`;
    return `<button class="bd-c${gone ? ' off' : ''}" data-k="${kindOf(x)}" data-a="bdToggle" data-id="${esc(p.id)}" data-p="${esc(x.id)}" aria-pressed="${!gone}" aria-label="${aria(x, gone)}">
      <span class="bd-in">
        <span class="bd-face bd-front" aria-hidden="true">
          <i class="bd-mk ok">${CHECK}</i>
          <span class="bd-art"><img src="${src}" alt="" width="320" height="320" decoding="async"></span>
          <b class="bd-n">${f.n}</b><small class="bd-l">${f.l}</small>
          <em class="bd-pr">${fmt(x.stars)}${star()}</em>
        </span>
        <span class="bd-face bd-back" aria-hidden="true">
          <i class="bd-mk add">${PLUS}</i>
          <span class="bd-med"><img src="${src}" alt="" width="320" height="320" decoding="async"></span>
          <b class="bd-bt">${$t('не в наборе')}</b><small class="bd-bs">${$t('нажми — вернуть')}</small>
          <em class="bd-pr">${fmt(x.stars)}${star()}</em>
        </span>
      </span>
    </button>`;
  }

  // итог под картами: «твой набор» значками игры (убранные — серые), «по отдельности», цена; just — цену только что поменяли
  // (кнопка один раз «отзывается»)
  function sumHtml(p, o, just = false) {
    const e = eff(p), off = offOf(p);
    // «по отдельности» — столько звёзд стоили бы те же награды по самому выгодному набору искр
    const apart = o.bestRate > 0 ? Math.round(e.value / o.bestRate) : 0;
    const min = p.min && e.stars === p.min && keptOf(p).reduce((s, x) => s + x.stars, 0) < p.min;
    const mini = p.parts.map((x) => `<i class="bd-mi${off.includes(x.id) ? ' off' : ''}" data-k="${kindOf(x)}">${ICONS[kindOf(x)]()}</i>`).join('');
    return `<span class="bd-sl">
        <span class="bd-set"><small>${$t('твой набор')}</small><span class="bd-mini" role="img" aria-label="${$t('в наборе {0} из {1}', p.parts.length - off.length, p.parts.length)}">${mini}</span></span>
        ${apart > e.stars ? `<span class="bd-sep"><small>${$t('по отдельности')}</small><s>${fmt(apart)}${star()}</s></span>` : ''}${o.mine || ''}
      </span>
      <span class="bd-buy${just ? ' just' : ''}">${min ? `<em class="bd-min">${$t('минимум {0}', fmt(p.min))}${star()}</em>` : ''}${o.price(e)}</span>`;
  }
  const badge = (p, o) => { const x = xText(eff(p), o.bestRate); return x ? $t('выгоднее наборов ×{0}', x) : ''; };

  // Карточка в панели «За Telegram Stars» (app.js shopPage). o: gm — режим «В подарок», tl — сколько осталось («ещё 6 дней»),
  // bestRate — искр за звезду у самого выгодного набора, price(e) — кнопка цены для набора e (купить или подарить),
  // mine — фишка «у тебя уже есть» в режиме подарка
  function card(p, o) {
    last[p.id] = { p, o };
    const b = badge(p, o), off = offOf(p);
    return `<div class="sx-dealc pack-row bd${o.gm ? ' gift' : ''}" data-deal="${esc(p.id)}" data-bd="${esc(p.id)}">
      <div class="sx-dhero" style="--dimg:url('/visuals/stars/${esc(p.id)}-hero.webp?v=${V}')"><span class="sx-deal bd-x"${b ? '' : ' hidden'}>${b}</span>
        <span class="sx-dtime">${IC('clock')}<span>${$t('акция недели · {0}', o.tl)}</span></span>
        <div class="sx-dtitle"><h4>${esc(p.name || '')}</h4><span>${$t('Оставь только то, что тебе нужно')}</span></div></div>
      <div class="bd-body">
        <p class="bd-hint">${IC('star-gold')}<span>${$t('Нажми на карту — уберёшь её из набора')}</span></p>
        <div class="bd-cards">${p.parts.map((x) => cardHtml(p, x, off.includes(x.id))).join('')}</div>
        <div class="bd-sum">${sumHtml(p, o)}</div>
        <p class="bd-note"><span><i class="bd-nw">${$t('Цена — сумма оставленного, от {0}', `<b>${fmt(p.min || 0)}${star()}</b>`)}</i> · <i class="bd-nw">${$t('вся акция — {0}', `<b>${fmt(p.stars)}${star()}</b>`)}</i></span>
          <span class="bd-once">${o.gm ? $t('одному игроку — один раз') : $t('Покупка одна: что оставишь в наборе, то и купишь')}</span></p>
      </div>
    </div>`;
  }

  // нажатие по карте: убрать награду из набора (карта переворачивается) или вернуть; последнюю убрать нельзя. Сама карта не
  // пересобирается — у неё меняется класс, и поворот идёт по CSS; итог под картами и наклейка «×N» — заново. Шапка (за ней
  // следит счётчик «+1» новой акции) и прокрутка страницы остаются на месте
  function toggle(id, part, el) {
    const L = last[id];
    const x = L?.p.parts.find((y) => y.id === part);
    if (!x) return;
    const off = offOf(L.p), gone = !off.includes(part);
    if (gone && keptOf(L.p).length <= 1) {
      ctx.haptic?.('rigid');
      if (el) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); }
      toast($t('Хотя бы одна награда должна остаться'), true);
      return;
    }
    S.bdOff = { ...(S.bdOff || {}), [id]: gone ? [...off, part] : off.filter((y) => y !== part) };
    ctx.haptic?.('light');
    for (const root of document.querySelectorAll(`.sx-dealc[data-bd="${CSS.escape(id)}"]`)) {
      const c = root.querySelector(`.bd-c[data-p="${CSS.escape(part)}"]`);
      if (c) { c.classList.remove('nope'); c.classList.toggle('off', gone); c.setAttribute('aria-pressed', String(!gone)); c.setAttribute('aria-label', aria(x, gone)); }
      const sum = root.querySelector('.bd-sum'), b = root.querySelector('.bd-x');
      if (sum) sum.innerHTML = sumHtml(L.p, L.o, true);
      const t = badge(L.p, L.o);
      if (b) { b.textContent = t; b.hidden = !t; }
    }
  }

  const handlers = {
    bdToggle: (d, el) => toggle(d.id, d.p, el),
  };

  return { handlers, card, eff, args };
}
