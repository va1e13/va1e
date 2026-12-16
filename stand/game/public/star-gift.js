// Подарки за звёзды (20.11.2026, хозяин игры: «давай добавим и оформим функцию в магазин чтобы можно было дарить все что
// продается за звезды другим пользователям и чтобы им это приходило на почту после покупки»). Сервер — server/game/payments.js
// (giftPacksView, giftWho, checkGift, grantGift) и mail.js (sendPackGift): подарок — тот же счёт Stars, в нём ещё получатель;
// после оплаты получателю приходит письмо «Подарок от <ник>», забирает он сам.
// Здесь: в панели «За Telegram Stars» переключатель «Себе / В подарок» (в подарок — все товары, и те, что себе уже не купить,
// у каждого «Подарить»), окно «Кому подарить?» (друзья, гильдия, поиск по нику, @нику и id; себе и тому, кому этот набор не
// подарить, — строка с причиной), окно «Подарить?» с тем, что получатель найдёт в почте, оплата и сцена «Подарок отправлен»
// (fx.giftSentScene). Письмо-подарок у получателя рисует app.js (mailLetterCard → giftHero отсюда).
// Обработчики и поля состояния — с приставкой starGift / sg (имена общие на всю игру: test/handlers.test.js).
import { $t } from '/i18n.js';
import { EMOTE_PACKS, emoteSrc } from '/cosmetics.js'; // эмодзи набора акции «Сладкая тьма» (26.11.2026)

const IMG = (id) => `/visuals/stars/${encodeURIComponent(id)}.webp?v=3`;
const GIFT_IMG = '<img class="sg-gic" src="/visuals/icons/gift.webp?v=2" alt="" width="160" height="160" decoding="async">';
const SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M15.3 15.3 20 20" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';

export function createStarGift(ctx) {
  const { S, api, esc, fmt, pl, toast, openSheet, closeSheet, render, playerAva, IC, RWS, ICON, autoIcon, fx, IN_TG, tg, packPick, locale, rewardToast } = ctx;
  // оплата деньгами (public/pay.js, 20.11.2026): в окне «Подарить?» — три способа вместо одной кнопки звёзд
  const payGift = (p, to) => (ctx.payGift ? ctx.payGift(p, to) : '');
  // цена в рублях у русского игрока (20.11.2026, app.js priceRub; '' — звёзды, как раньше)
  const rubOf = (p) => (ctx.priceRub ? ctx.priceRub(p) : '');

  // включён ли режим «В подарок» (S.sgMode) и умеет ли сервер подарки (shop.gifts; старый сервер — переключателя нет)
  const can = () => Array.isArray(S.shop?.gifts) && S.shop.gifts.length > 0;
  const on = () => can() && !!S.sgMode;
  // акция-конструктор (public/deal-build.js, 10.12.2026): в подарок уходит набор из оставленных частей — ctx.packFor
  const packOf = (id) => { const p = (S.shop?.gifts || []).find((x) => x.id === id) || null; return p && ctx.packFor ? ctx.packFor(p) : p; };
  const nameOf = (p) => (p.deal || p.nyTickets || p.skin ? esc(p.name || '') : p.sub ? $t('«Блеск» на {0} дней', p.days || S.roster.sub.days) : p.pass ? $t('Премиум-пропуск') : p.starter ? $t('Стартовый набор')
    : `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`);
  const islandName = (i) => S.roster?.islands?.[i]?.name || '';
  const lineOf = (r) => [r.level ? $t('ур. {0}', r.level) : '', islandName(r.island)].filter(Boolean).join(' · ');

  // ---------- магазин: переключатель и кнопка «Подарить» ----------
  function bar() {
    if (!can()) return '';
    const g = on();
    return `<div class="sg-mode" role="tablist" aria-label="${$t('Кому покупка')}">
        <button role="tab" class="${g ? '' : 'on'}" aria-selected="${!g}" data-a="starGiftMode" data-m="self">${$t('Себе')}</button>
        <button role="tab" class="${g ? 'on' : ''}" aria-selected="${g}" data-a="starGiftMode" data-m="gift">${GIFT_IMG}<span>${$t('В подарок')}</span></button>
      </div>
      ${g ? `<p class="sg-hint">${IC('mail')}<span>${$t('Подарок придёт письмом в почту игры — получатель заберёт его там. ×2 первой покупки — только себе.')}</span></p>` : ''}`;
  }
  // кнопка цены в режиме подарка: та же золотая (платное — золотом), с коробкой. Число и звезда — не в span: у .star-price
  // span вечная анимация звезды (theme.css starSpin), в режиме подарка всё стоит
  const btn = (p) => { const rub = rubOf(p);
    return `<button class="btn star-price sg-give" data-a="starGift" data-id="${esc(p.id)}" aria-label="${$t('Подарить')} · ${rub || `${p.stars} Stars`}">${GIFT_IMG}<b class="sg-gp">${rub || p.stars}</b>${rub ? '' : `<i class="sg-star" aria-hidden="true">${ICON.star}</i>`}</button>`; };
  // у тебя самого этот разовый набор или пропуск уже есть / ждёт в почте — фишкой в карточке (в подарок всё равно можно)
  const mine = (p) => (p.mine === 'have' ? `<span class="sg-mine">${$t('у тебя уже есть')}</span>`
    : p.mine === 'mail' ? `<span class="sg-mine mail">${$t('у тебя — в почте')}</span>` : '');

  // ---------- что получатель найдёт в письме ----------
  function contents(p) {
    const row = (ic, b, t) => `<div class="sg-li"><i aria-hidden="true">${ic}</i><span><b>${b}</b>${t ? `<small>${t}</small>` : ''}</span></div>`;
    const sub = S.roster.sub;
    if (p.sub) {
      return row(IC('crown-tiara'), $t('«Блеск» на {0} дней', p.days || sub.days), $t('не подписка: дни прибавятся к «Блеску» получателя'))
        + row(RWS(sub.dailyIskry), $t('{0} искр каждый день', fmt(sub.dailyIskry)), $t('и {0} {1} стандартного пака', sub.dailyStd, pl(sub.dailyStd, 'крутка', 'крутки', 'круток')))
        + row(IC('chest-epic'), $t('{0} сундука дня вместо одного', sub.boxes), $t('+{0} наградных побед в день', sub.extraWins))
        + (sub.extraChests ? row(IC('chest-podium'), $t('+{0} сундук подиума', sub.extraChests), '') : '');
    }
    if (p.pass) {
      return row(IC('crown-premium'), $t('Премиум-пропуск сезона'), $t('того сезона, в котором заберёт подарок'))
        + row(IC('mythic-heart'), $t('Mythic на выбор'), $t('и премиум-награды всех 20 уровней'))
        + (p.value ? row(RWS(p.value), $t('≈ {0} искр в наградах сезона', fmt(p.value)), '') : '');
    }
    // тянки на выбор (у набора только одного верса — акция «Дары Тейвата», 03.12.2026: pick.verse — его короткое имя в строке)
    const pickRow = () => {
      const n = p.picks || 1;
      const pv = p.pick?.verse && S.roster.verses?.find((v) => v.id === p.pick.verse), rl = S.roster.rarity[p.pick?.rarity]?.label || '';
      return row(IC(p.pick.rarity === 'mythic' ? 'mythic-heart' : 'chest-legendary'), `${n > 1 ? `${n} ` : ''}${pv ? $t('{0} «{1}» на выбор', rl, esc(pv.short || pv.name)) : $t('{0} на выбор', rl)}`, $t('тянок выберет, когда заберёт'));
    };
    if (p.deal && p.looks) { // набор с украшениями (акция «Сладкая тьма», 26.11.2026): искры и пять украшений навсегда;
      // «Дары Тейвата» (04.12.2026) — ещё тянки верса, крутки баннера и вещь наугад (вид выпадет при оплате, письмо её назовёт)
      const L = p.looks, pic = (src) => `<img class="sg-lkic" src="${src}" alt="" width="160" height="160" decoding="async">`;
      const em = EMOTE_PACKS[L.emotes];
      return (p.pick ? pickRow() : '')
        + (p.iskry ? row(RWS(p.iskry), `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`, $t('сразу в кошелёк')) : '')
        + (p.pick && p.ticketsVerse ? row(IC('ticket-verse'), `${fmt(p.ticketsVerse)} ${$t('круток баннера')}`, '') : '')
        + (p.essence ? row(ICON.essence, `${fmt(p.essence)} ${$t('эссенции')}`, $t('для Преображения')) : '') // с 26.11.2026 — 100
        + (p.item && ctx.itemMystery ? row(ctx.itemMystery(p.item.q), $t('Вещь для тянки +{0}%', ctx.itemPct(p.item.q)), ctx.itemQName(p.item.q)) : '')
        + (L.frame ? row(pic(`/visuals/frames/sm/${esc(L.frame)}.webp?v=1`), $t('Рамка профиля «{0}»', esc(p.name || '')), $t('навсегда')) : '')
        + (L.title ? row(IC('medal'), $t('Титул «{0}»', esc(S.roster.titles?.[L.title] || '')), $t('со своей плашкой')) : '')
        + (L.bg ? row(pic('/visuals/icons/picture.webp?v=1'), $t('Фон профиля'), $t('паспорт в профиле')) : '')
        + (L.stage ? row(pic('/visuals/icons/toast-showcase.webp?v=1'), $t('Витрина'), $t('сцена для трёх карт')) : '')
        + (em ? row(pic(emoteSrc(em.ids[0])), $t('{0} живых эмодзи', em.ids.length), $t('в бою и в чате гильдии')) : '');
    }
    // новогодний ивент (14.12.2026): вращения рулетки и наряд — одной строкой
    if (p.nyTickets) return row(ctx.wheelIc?.() || '', `${fmt(p.nyTickets)} ${pl(p.nyTickets, 'вращение', 'вращения', 'вращений')}`, $t('рулетка подарков новогоднего ивента'));
    if (p.skin) return row(`<img class="sg-lkic" src="/visuals/skins/sm/${esc(p.skin)}.webp?v=1" alt="" width="400" height="585" decoding="async">`, esc(p.name || ''), $t('навсегда, надевается в карточке тянки'));
    if (p.deal) { // акция недели (20.11.2026): тянки на выбор, искры, крутки баннера, эссенция
      return (p.pick ? pickRow() : '')
        + (p.iskry ? row(RWS(p.iskry), `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`, $t('сразу в кошелёк')) : '')
        + (p.ticketsVerse ? row(IC('ticket-verse'), `${fmt(p.ticketsVerse)} ${$t('круток баннера')}`, '') : '')
        + (p.essence ? row(ICON.essence, `${fmt(p.essence)} ${$t('эссенции')}`, $t('для Преображения')) : '')
        + (p.nySpins ? row(ctx.wheelIc?.() || '', `${fmt(p.nySpins)} ${pl(p.nySpins, 'вращение', 'вращения', 'вращений')}`, $t('рулетка подарков — сверху')) : '');
    }
    if (p.starter) { // крутки баннера — с 25.11.2026
      return row(RWS(p.iskry), `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`, $t('сразу в кошелёк'))
        + (p.ticketsVerse ? row(IC('ticket-verse'), `${fmt(p.ticketsVerse)} ${$t('круток баннера')}`, '') : '')
        + row(IC('chest-legendary'), $t('{0} на выбор', packPick(p)), $t('тянку выберет, когда заберёт'))
        + (p.autoBattle ? row(`<span class="sg-auto">${autoIcon()}</span>`, $t('Автобой навсегда'), $t('ИИ доигрывает бой с навыками')) : '');
    }
    return row(RWS(p.iskry), `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`, $t('сразу в кошелёк, без ×2 первой покупки'));
  }

  // ---------- «Кому подарить?» ----------
  const rowHtml = (r, id) => (r.why
    ? `<div class="sg-row off" aria-disabled="true"><span class="ava">${playerAva(r)}</span><span class="grow"><b>${esc(r.nick)}</b><small class="why">${esc(r.why)}</small></span></div>`
    : `<button class="sg-row" data-a="starGiftAsk" data-id="${esc(id)}" data-to="${r.id}"><span class="ava">${playerAva(r)}</span><span class="grow"><b>${esc(r.nick)}</b><small>${esc(lineOf(r))}</small></span>${GIFT_IMG}</button>`);
  const secHtml = (title, list, id) => (list.length ? `<div class="sg-sec"><h4>${title}<i>${list.length}</i></h4>${list.map((r) => rowHtml(r, id)).join('')}</div>` : '');
  function whoHtml(id) {
    const W = S.sgWho;
    if (!W || W.pack !== id) return `<div class="sg-load">${$t('Загружаем друзей…')}</div>`;
    if (W.q) {
      if (W.busy) return `<div class="sg-load">${$t('Ищем…')}</div>`;
      return W.list?.length ? secHtml($t('Нашлись'), W.list, id)
        : `<div class="sg-none"><b>${$t('Никого не нашли')}</b><small>${$t('Проверь ник или попроси у друга его id — он есть в профиле')}</small></div>`;
    }
    const gname = S.me?.guild?.name;
    const out = secHtml($t('Друзья'), W.friends || [], id) + secHtml(gname ? $t('Гильдия «{0}»', esc(gname)) : $t('Гильдия'), W.guild || [], id);
    return out || `<div class="sg-none"><b>${$t('Друзей и гильдии пока нет')}</b><small>${$t('Найди игрока по нику, @нику в Telegram или id')}</small></div>`;
  }
  function pickHtml(p) {
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Кому подарить?')}</h2>
        <span class="qt-hsub sg-what"><img src="${IMG(p.id)}" alt="" width="256" height="256" decoding="async"><span><b>${nameOf(p)}</b><small>${$t('придёт в почту · {0}', `${p.stars} ★`)}</small></span></span></div>
      <div class="sg-find"><input class="field" data-sgq type="search" maxlength="40" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false"
        placeholder="${$t('Ник, @ник или id')}" aria-label="${$t('Ник, @ник или id')}" value="${esc(S.sgWho?.pack === p.id ? S.sgWho.q || '' : '')}">
        <button class="btn sg-go" data-a="starGiftFind" aria-label="${$t('Найти')}">${SEARCH}</button></div>
      <div class="sg-who" id="sg-who">${whoHtml(p.id)}</div>`;
  }
  const sheetClass = () => document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'sg-sh');
  async function openPick(id) {
    const p = packOf(id);
    if (!p) return;
    if (S.sgWho?.pack !== id) S.sgWho = { pack: id, q: '' };
    openSheet(pickHtml(p));
    sheetClass();
    if (S.sgWho.friends) return;
    try {
      const r = await api('gift/who', { pack: id });
      if (S.sgWho?.pack !== id) return;
      Object.assign(S.sgWho, { friends: r.friends || [], guild: r.guild || [] });
    } catch { S.sgWho = null; return; }
    paintWho(id);
  }
  // строки получателей меняются на месте: поле поиска не теряет курсор и набранное
  function paintWho(id) {
    const box = document.getElementById('sg-who');
    if (box && S.sgWho?.pack === id) box.innerHTML = whoHtml(id);
  }
  let findT = 0;
  async function find(id, q) {
    const W = S.sgWho;
    if (!W || W.pack !== id) return;
    q = q.trim();
    W.q = q;
    if (!q) { paintWho(id); return; }
    W.busy = true;
    paintWho(id);
    let r = null;
    try { r = await api('gift/who', { pack: id, q }, { silent: true }); } catch {}
    if (S.sgWho !== W || W.q !== q) return; // пока ждали, набрали другое
    W.busy = false;
    W.list = r?.list || [];
    paintWho(id);
  }
  document.addEventListener('input', (e) => {
    if (!e.target.matches?.('input[data-sgq]')) return;
    const id = S.sgWho?.pack, q = e.target.value;
    clearTimeout(findT);
    findT = setTimeout(() => find(id, q), q.trim() ? 400 : 0);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches?.('input[data-sgq]')) return;
    clearTimeout(findT);
    find(S.sgWho?.pack, e.target.value);
    e.target.blur(); // «Найти» на клавиатуре — убрать её
  });
  const whoById = (to) => {
    const W = S.sgWho || {};
    return [...(W.list || []), ...(W.friends || []), ...(W.guild || [])].find((r) => r.id === to) || null;
  };

  // ---------- «Подарить?» ----------
  function askHtml(p, r) {
    const test = !IN_TG || S.roster.testPurchases;
    const notes = [
      `${IC('mail')}<span>${$t('Придёт письмом в почту игры — {0} заберёт, когда откроет игру', `<b>${esc(r.nick)}</b>`)}</span>`,
      !p.sub && !p.pass && !p.starter && !p.deal ? `${IC('iskry')}<span>${$t('×2 первой покупки — только себе: подарок его не тратит')}</span>` : '',
    ].filter(Boolean);
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Подарить?')}</h2></div>
      <div class="sg-to"><span class="sg-pk"><img class="pk" src="${IMG(p.id)}" alt="" width="256" height="256" decoding="async">${GIFT_IMG}</span>
        <i class="sg-arr" aria-hidden="true">→</i><span class="ava">${playerAva(r)}</span></div>
      <p class="sg-for"><b>${esc(r.nick)}</b><small>${esc(lineOf(r))}</small></p>
      <div class="ux-w-rb sg-get"><h4>${$t('Найдёт в почте')}</h4>${contents(p)}</div>
      <div class="sg-notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div>
      ${payGift(p, r.id) ? `<h4 class="sg-payh">${$t('Как оплатить?')}</h4>${payGift(p, r.id)}`
        : `<button class="btn star-price block sg-pay" data-a="starGiftPay" data-id="${esc(p.id)}" data-to="${r.id}">${GIFT_IMG}<b>${$t('Подарить за {0}', rubOf(p) || p.stars)}</b>${rubOf(p) ? '' : `<i class="sg-star" aria-hidden="true">${ICON.star}</i>`}</button>`}
      <button class="btn block sg-other" data-a="starGift" data-id="${esc(p.id)}">${$t('Выбрать другого')}</button>
      ${test ? `<p class="sg-test">${$t('Идёт тест: покупка бесплатная, Stars не списываются.')}</p>` : ''}`;
  }

  // ---------- после оплаты ----------
  // сцена «Подарок отправлен»; «меньше движения» — то же окном
  async function sent(p, r) {
    const title = $t('Подарок отправлен');
    const sub = $t('{0} заберёт его в почте', `<b>${esc(r.nick)}</b>`);
    if (fx.reduced) {
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="sg-done"><span class="sg-pk"><img class="pk" src="${IMG(p.id)}" alt="" width="256" height="256">${GIFT_IMG}</span>
        <h2>${title}</h2><p>${sub}</p><span class="ava">${playerAva(r)}</span></div>
        <button class="btn primary block sg-ok" data-a="closeSheet">${$t('Готово')}</button>`);
      sheetClass();
      return;
    }
    await fx.giftSentScene({ img: IMG(p.id), ava: playerAva(r), nick: esc(r.nick), title, sub });
  }
  async function pay(id, to) {
    const p = packOf(id), r = whoById(to);
    if (!p || !r) return;
    if (!IN_TG || S.roster.testPurchases) {
      await api('stars/dev-buy', { pack: id, to, ...(ctx.packArgs ? ctx.packArgs(p) : {}) });
      closeSheet();
      S.sgWho = null; // у получателя этот набор, может быть, уже не подарить — списки заново
      await sent(p, r);
      S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
      render();
      return;
    }
    const paidBefore = S.me?.paid || 0;
    const { link } = await api('stars/invoice', { pack: id, to, ...(ctx.packArgs ? ctx.packArgs(p) : {}) });
    tg.openInvoice(link, async (status) => {
      if (status === 'paid') {
        closeSheet();
        S.sgWho = null;
        // подарок зачисляет вебхук бота — ждём, пока он дойдёт (me.paid покупателя растёт), до ~12 с
        for (let i = 0; i < 16 && (S.me?.paid ?? paidBefore + 1) <= paidBefore; i++) {
          await new Promise((res) => setTimeout(res, 750));
          await api('me', {}, { silent: true }).catch(() => {});
        }
        await sent(p, r);
        S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
        render();
      } else if (status === 'failed') toast($t('Оплата не прошла'), true);
    });
  }

  // ---------- письмо-подарок у получателя ----------
  // коробка с бантом, из-за неё выглядывает товар; just — только что забрал: коробка открывается, товар поднимается
  function giftHero(m, just = false) {
    const pk = m.reward?.pack;
    if (!pk) return '';
    return `<div class="ml-gift${m.claimed ? ' open' : ''}${just ? ' just' : ''}" aria-hidden="true">
      <i class="ml-gglow"></i><img class="ml-gpk" src="${IMG(pk)}" alt="" width="256" height="256" decoding="async">
      <img class="ml-gbx" src="/visuals/icons/gift.webp?v=2" alt="" width="160" height="160" decoding="async"></div>`;
  }
  // фишки содержимого подарка в письме (искры и тянку на выбор рисует mailRewardPills в app.js)
  function pills(r) {
    const out = [];
    if (r?.starter) out.push(`<span class="sg-auto">${autoIcon()}</span>${$t('автобой навсегда')}`);
    if (r?.subDays) out.push(`${IC('crown-tiara')}${$t('«Блеск» на {0} дней', r.subDays)}`);
    if (r?.pass) out.push(`${IC('crown-premium')}${$t('Премиум-пропуск сезона')}`);
    // украшения набора акции (26.11.2026): одной фишкой с первым стикером набора
    if (r?.looks) out.push(`<img class="sg-lkic" src="${emoteSrc(EMOTE_PACKS[r.looks.emotes]?.ids[0] || 'hi')}" alt="" width="256" height="256">${$t('5 украшений профиля')}`);
    return out;
  }
  // что сказать после «Забрать»: «Блеск» — до какого числа, пропуск — открыт (искры летят в кошелёк сами — claimFx)
  function claimed(got) {
    if (!got) return;
    if (got.sub) rewardToast($t('«Блеск» до {0}', new Date(got.sub).toLocaleDateString(locale())), $t('Подарок получен'), 'crown-tiara');
    else if (got.pass) rewardToast($t('Премиум-награды — в окне сезона'), $t('Премиум-пропуск открыт'), 'crown-premium');
    else if (got.autoBattle) rewardToast($t('Выбери тянку — она ждёт в наградах'), $t('Стартовый набор твой'), 'gift');
    // украшения набора акции (26.11.2026, mail.js grantMail → looks): надеть — в окне «Профиль»
    else if (got.looks && Object.keys(got.looks).length) rewardToast($t('Надень их в окне «Профиль»'), $t('Украшения твои'), 'toast-frame');
  }

  const handlers = {
    starGiftMode: (d) => { S.sgMode = d.m === 'gift'; render(); },
    starGift: (d) => openPick(d.id),
    starGiftFind: () => { const el = document.querySelector('input[data-sgq]'); clearTimeout(findT); find(S.sgWho?.pack, el?.value || ''); },
    starGiftAsk: (d) => {
      const p = packOf(d.id), r = whoById(Number(d.to));
      if (!p || !r) return;
      openSheet(askHtml(p, r));
      sheetClass();
    },
    starGiftPay: (d) => pay(d.id, Number(d.to)),
  };

  // для оплаты деньгами (public/pay.js): получатель по id, окно «Подарить?» заново, сцена «Подарок отправлен»
  const ask = (id, to) => handlers.starGiftAsk({ id, to });
  const sentById = (id, r) => { const p = packOf(id); return p ? sent(p, r) : undefined; };

  return { handlers, bar, btn, mine, on, giftHero, pills, claimed, nameOf, who: whoById, ask, sentById };
}
