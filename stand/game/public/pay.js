// Оплата деньгами (20.11.2026, хозяин игры: «настрой и оформи оплату через сбп и ру карты через мой акк юкассы … и также
// добавь пейпал и иностранные карты виза и мастеркард через лаватоп»). Сервер — server/game/money.js: ЮKassa (рубли —
// СБП и карты РФ) и lava.top (доллары — Visa / Mastercard и PayPal) рядом со звёздами Telegram. С 23.11.2026 lava.top —
// ещё и рубли (СБП, карта РФ; пока нет ЮKassa) и Apple Pay в долларах (хозяин игры: «Да, добавь», «и apple pay тоже добавь»).
// Здесь: окно «Как оплатить?» у любого товара за звёзды (три строки; у строк lava.top способы — кнопками под ней: в рублях
// «СБП» и «Карта РФ», в долларах «Visa / Mastercard», «Apple Pay» — не на Android — и «PayPal»), то же — в окне
// «Подарить?» (star-gift.js берёт его через ctx.payGift), шаг «Почта для чека» (почту сервер запоминает: me.pay.email),
// ожидание оплаты: страница провайдера открывается в браузере (Telegram.WebApp.openLink), игра раз в PAY.checkSeconds
// спрашивает сервер (pay/status) и сама показывает сцену покупки или подарка; окно можно закрыть — опрос идёт дальше,
// а после перезапуска игры заказ подхватывается из me.pay.wait (resume). Вечных анимаций нет: ожидание — неподвижное окно.
// Обработчики и поля состояния — с приставкой pay (имена общие на всю игру: test/handlers.test.js).
import { $t } from '/i18n.js';

const IMG = (id) => `/visuals/stars/${encodeURIComponent(id)}.webp?v=3`;
// карта РФ — значок в рисовке набора visuals/icons: контур тушью, плоская заливка, одна тень и один блик
const CARD_IC = `<svg class="pm-card" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="12" width="40" height="27" rx="5" fill="#160b2a"/>
  <rect x="3" y="9" width="40" height="27" rx="5" fill="#ff5aa5" stroke="#160b2a" stroke-width="2.5"/><rect x="3" y="15" width="40" height="5" fill="#160b2a"/>
  <rect x="8" y="24" width="9" height="6" rx="1.5" fill="#ffd36b" stroke="#160b2a" stroke-width="1.5"/><path d="M9 12.5h14" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg>`;
const EMAIL_RE = /^[^\s@<>()",;:]{1,64}@[a-z0-9а-яё.-]{1,190}\.[a-zа-яё]{2,24}$/i;
const WAIT_MS = 30 * 60e3; // сколько ждём оплату (PAY.waitMinutes на сервере)

export function createPay(ctx) {
  const { S, api, esc, fmt, toast, openSheet, closeSheet, render, ICON, IC, IN_TG, tg, haptic } = ctx;

  // способы, которые умеет сервер (roster.pay); старый сервер — поля нет, оплата только звёздами
  const methods = () => S.roster?.pay || {};
  const on = () => !!(methods().yookassa || methods().lava);
  const rawPack = (id, gift) => ((gift ? S.shop?.gifts : S.shop?.packs) || []).find((p) => p.id === id)
    || (S.shop?.gifts || []).find((p) => p.id === id) || null;
  // акция-конструктор (public/deal-build.js, 10.12.2026): платят за набор из оставленных частей — ctx.packFor, в заказе — parts
  const packOf = (id, gift) => { const p = rawPack(id, gift); return p && ctx.packFor ? ctx.packFor(p) : p; };
  const rub = (p) => `${fmt(p.rub)} ₽`;
  // знак доллара — шрифтом Golos Text 700 (.pm-usd в skin.css, 20.11.2026, хозяин игры: «значок доллара на ценах сделай
  // нормальным» — у M PLUS Rounded черта у «$» торчит еле-еле, на экране ПК он читался как «S»). Сумма — одним span: в
  // строке способа (.pm-pr, flex с промежутком) знак иначе отъехал бы от цифр
  const usd = (p) => `<span class="pm-sum"><span class="pm-usd">$</span>${Number(p.usd).toFixed(2)}</span>`;
  const nameOf = (p) => (p.deal || p.nyTickets || p.skin ? esc(p.name || '') : p.sub ? $t('«Блеск» на {0} дней', p.days || S.roster.sub.days) : p.pass ? $t('Премиум-пропуск') : p.starter ? $t('Стартовый набор')
    : `${fmt(p.iskry)} ${ctx.pl(p.iskry, 'искра', 'искры', 'искр')}`);
  // почта маской: a***@gmail.com
  const masked = (e) => { const [n, d] = String(e || '').split('@'); return d ? `${n.slice(0, 1)}***@${d}` : ''; };
  const needEmail = (m) => !!methods()[m]?.email;
  const provName = (m) => (m === 'lava' ? 'lava.top' : $t('ЮKassa'));
  const sheetClass = () => document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'pm-sh');
  // способы lava.top, которые есть у сервера (roster.pay.lava.via; у сервера до 23.11.2026 — только card и paypal)
  const lavaHas = (v) => !!methods().lava?.via?.includes(v);
  // на Android Apple Pay нет — кнопку не показываем
  const android = () => /android/i.test(`${tg?.platform || ''} ${navigator.userAgent || ''}`);
  const VIA = { card: () => $t('Visa / Mastercard'), applepay: () => 'Apple Pay', paypal: () => 'PayPal', sbp: () => $t('СБП'), rucard: () => $t('Карта РФ') };
  // в рублях ли заказ: ЮKassa — всегда, у lava.top — СБП и карта РФ
  const inRub = (m, via) => m !== 'lava' || via === 'sbp' || via === 'rucard';

  // ---------- способы оплаты: строки окна «Как оплатить?» и окна «Подарить?» ----------
  // to — подарок (кому; звёзды тогда — starGiftPay из star-gift.js)
  function optsHtml(p, to) {
    const M = methods();
    const data = (extra) => `data-id="${esc(p.id)}"${to ? ` data-to="${to}"` : ''}${extra}`;
    const row = (a, ic, title, sub, price, extra = '', cls = '') => `<button class="pm-opt${cls}" data-a="${a}" ${data(extra)}>
      <i class="pm-ic" aria-hidden="true">${ic}</i><span class="grow"><b>${title}</b><small>${sub}</small></span><em class="pm-pr">${price}</em></button>`;
    // строка lava.top со способами под ней (раскрыта — S.payOpen: 'rub' или 'usd'); off — сумма меньше, чем она принимает
    const fold = (kind, ic, title, sub, price, vias, off, note = '') => {
      if (off) return `<div class="pm-opt off" aria-disabled="true"><i class="pm-ic" aria-hidden="true">${ic}</i><span class="grow"><b>${title}</b><small>${off}</small></span></div>`;
      const open = S.payOpen === kind;
      return `<div class="pm-lava${open ? ' open' : ''}">
        ${row('payFold', ic, title, sub, price, ` data-k="${kind}" aria-expanded="${open}"`)}
        ${open ? `<div class="pm-via" data-n="${vias.length}">${vias.map((v) => `<button class="btn" data-a="payGo" ${data(` data-m="lava" data-v="${v}"`)}>${VIA[v]()}</button>`).join('')}${note}</div>` : ''}</div>`;
    };
    const stars = row(to ? 'starGiftPay' : 'payStars', IC('star-gold'), $t('Звёзды Telegram'), $t('оплата прямо в Telegram'),
      `${p.stars}<span class="pm-st" aria-hidden="true">${ICON.star}</span>`, '', ' stars');
    // рубли: ЮKassa — одной строкой (её страница сама предложит СБП и карту); без неё — lava.top, «СБП» и «Карта РФ» под строкой
    const rubVia = ['sbp', 'rucard'].filter(lavaHas);
    const yk = !p.rub ? '' : M.yookassa ? row('payGo', CARD_IC, $t('СБП и карты РФ'), $t('ЮKassa · рубли'), rub(p), ' data-m="yookassa"')
      : rubVia.length ? fold('rub', CARD_IC, $t('СБП и карты РФ'), $t('lava.top · рубли'), rub(p), rubVia,
        p.rub < (M.lava.minRub || 0) ? $t('lava.top принимает от {0} ₽ — этот набор оплати звёздами', fmt(M.lava.minRub)) : '',
        rubVia.includes('rucard') ? `<p class="pm-vnote">${$t('Карты Сбера, Т-Банка, Альфа-Банка и Росбанка lava.top сейчас не принимает — с ними плати по СБП')}</p>` : '')
      : '';
    // доллары — lava.top (от $5: roster.pay.lava.min; у дешёвых наборов строка неактивна и говорит почему)
    const usdVia = ['card', 'applepay', 'paypal'].filter((v) => (v === 'card' || lavaHas(v)) && !(v === 'applepay' && android()));
    const usdTitle = usdVia.includes('applepay') ? $t('Apple Pay, PayPal и иностранные карты') : $t('PayPal и иностранные карты');
    const lava = !M.lava || !p.usd ? '' : fold('usd', IC('globe'), usdTitle, $t('lava.top · доллары'), usd(p), usdVia,
      p.usd < (M.lava.min || 0) ? $t('lava.top принимает от ${0} — этот набор оплати звёздами или картой РФ', M.lava.min) : '');
    const mail = S.me?.pay?.email && (M.lava || M.yookassa?.email)
      ? `<p class="pm-mail">${IC('mail')}<span>${$t('Чек — на {0}', `<b>${esc(masked(S.me.pay.email))}</b>`)}</span><button class="btn pm-mch" data-a="payMail">${$t('Изменить')}</button></p>` : '';
    return `<div class="pm-opts">${stars}${yk}${lava}</div>${mail}`;
  }

  function pickHtml(p) {
    const notes = [
      p.double ? $t('×2 первой покупки — любым способом') : '',
      p.sub && on() ? $t('За рубли и доллары «Блеск» — 30 дней разово, без автопродления') : '',
    ].filter(Boolean);
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Как оплатить?')}</h2>
        <span class="qt-hsub pm-what"><img src="${IMG(p.id)}" alt="" width="256" height="256" decoding="async"><span><b>${nameOf(p)}</b>
        <small>${p.sub ? $t('{0} искр и {1} {2} каждый день', S.roster.sub.dailyIskry, S.roster.sub.dailyStd, ctx.pl(S.roster.sub.dailyStd, 'крутка', 'крутки', 'круток')) : p.pass ? $t('этот сезон') : p.starter ? $t('один раз') : p.deal ? $t('акция недели · один на игрока') : $t('сразу в кошелёк')}</small></span></span></div>
      ${optsHtml(p, null)}
      ${notes.length ? `<div class="pm-notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''}`;
  }

  // окно «Как оплатить?» (кнопка цены в магазине, «Оформить» в окне «Блеска», премиум в окне сезона)
  async function pick(id) {
    if (!S.shop?.packs) S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
    const p = packOf(id);
    if (!p) return ctx.buyStars(id);
    S.payOpen = null;
    S.payPick = { id };
    openSheet(pickHtml(p));
    sheetClass();
  }
  // перерисовать открытое окно выбора на месте (раскрыли строку lava.top, сменили почту)
  function repaint() {
    const P = S.payPick;
    if (!P) return;
    if (P.to) return ctx.giftAsk(P.id, P.to); // окно «Подарить?» рисует star-gift.js
    const p = packOf(P.id);
    if (p) { openSheet(pickHtml(p)); sheetClass(); }
  }

  // ---------- почта для чека ----------
  // value — что стоит в поле (по умолчанию — запомненная почта)
  function mailHtml(price, value = S.me?.pay?.email || '') {
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Почта для чека')}</h2></div>
      <p class="pm-mtxt">${IC('mail')}<span>${$t('Пришлём на неё чек об оплате. Запомним — в следующий раз спрашивать не будем.')}</span></p>
      <input class="field pm-mfield" data-paymail type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254"
        placeholder="name@mail.ru" aria-label="${$t('Почта для чека')}" value="${esc(value)}">
      <p class="pm-err" hidden></p>
      <button class="btn primary block pm-mgo" data-a="payMailGo">${price ? $t('Оплатить {0}', price) : $t('Сохранить')}</button>
      <button class="btn block pm-back" data-a="payBack">${$t('Назад')}</button>`;
  }
  // err — почему почту не приняли (показывается под полем)
  function askMail(price, err = '', value) {
    openSheet(mailHtml(price, value));
    sheetClass();
    const el = err && document.querySelector('.pm-err');
    if (el) { el.hidden = false; el.textContent = err; }
    setTimeout(() => document.querySelector('input[data-paymail]')?.focus(), 60);
  }
  // ошибка заказа — про почту (наша проверка или lava.top её не приняла): показываем её в окне почты, а не всплывашкой
  const mailErr = (m) => /почт|e-?mail/i.test(m || '');

  // ---------- оплата ----------
  async function go(d) {
    const m = d.m, via = d.v || null, to = d.to ? Number(d.to) : undefined;
    const p = packOf(d.id, !!to);
    if (!p) return;
    S.payPick = { id: d.id, ...(to ? { to } : {}) };
    S.payGo = { id: d.id, m, via, to };
    if (needEmail(m) && !S.me?.pay?.email) return askMail(inRub(m, via) ? rub(p) : usd(p));
    return create();
  }
  async function create(email) {
    const G = S.payGo;
    if (!G) return;
    const p = packOf(G.id, !!G.to);
    if (!G.to) ctx.buyMark?.(); // вещь наугад набора акции: что было до покупки (app.js packScene покажет, какая выпала)
    let r;
    try {
      r = await api('pay/create', { pack: G.id, method: G.m, via: G.via, ...(G.to ? { to: G.to } : {}), ...(email ? { email } : {}), origin: location.origin,
        ...(p && ctx.packArgs ? ctx.packArgs(p) : {}) },
        { quiet: mailErr });
    } catch (e) {
      // почту не приняли — снова окно почты с причиной под полем (сервер такую почту не запомнил); остальное показал api()
      if (mailErr(e.message) && p) {
        const was = email || S.me?.pay?.email || '';
        if (S.me?.pay) S.me.pay.email = null;
        askMail(inRub(G.m, G.via) ? rub(p) : usd(p), e.message, was);
        haptic?.('error');
      }
      return;
    }
    // пока ждём — сцена после оплаты знает, что показать: искры набора (×2 первой — как в магазине) или подарок
    S.payWait = { order: r.order, id: G.id, to: G.to || null, url: r.url, m: G.m, via: G.via, at: Date.now(),
      iskry: p ? (p.iskry || 0) * (p.double && !G.to ? 2 : 1) : 0, who: G.to ? ctx.giftWho(G.to) : null };
    S.payGo = null;
    openPage(r.url);
    showWait();
    poll(true);
  }
  // страница провайдера: в Telegram — во внешнем браузере, на стенде — новой вкладкой
  function openPage(url) {
    if (!url) return;
    try {
      if (IN_TG && tg?.openLink) tg.openLink(url);
      else window.open(url, '_blank', 'noopener');
    } catch {}
  }

  // ---------- ожидание ----------
  function waitHtml() {
    const W = S.payWait;
    const p = packOf(W.id, !!W.to);
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Ждём оплату')}</h2>
        <span class="qt-hsub pm-what"><img src="${IMG(W.id)}" alt="" width="256" height="256" decoding="async"><span><b>${p ? nameOf(p) : ''}</b>
        <small>${W.who ? $t('в подарок: {0}', esc(W.who.nick)) : W.m === 'lava' ? (VIA[W.via] || VIA.card)() : $t('СБП и карты РФ')}</small></span></span></div>
      <div class="pm-wait">${IC('clock')}<p>${$t('Страница оплаты {0} открылась в браузере. Оплати там — покупка придёт сюда сама.', `<b>${provName(W.m)}</b>`)}</p></div>
      <button class="btn primary block pm-again" data-a="payAgain">${$t('Открыть оплату')}</button>
      <button class="btn block pm-check" data-a="payCheck">${$t('Я оплатил — проверить')}</button>
      <button class="btn block pm-cancel" data-a="payCancel">${$t('Отменить')}</button>
      <p class="pm-foot">${$t('Окно можно закрыть: игра сама проверит оплату ещё {0} мин.', Math.max(1, Math.round((W.at + WAIT_MS - Date.now()) / 60e3)))}</p>`;
  }
  function showWait() {
    if (!S.payWait) return;
    openSheet(waitHtml());
    sheetClass();
    document.querySelector('#overlay .sheet')?.classList.add('pm-wsh');
  }
  const waitOpen = () => !!document.querySelector('#overlay .sheet.pm-wsh');

  // опрос сервера: раз в 3 с, пока заказ ждёт и игра на экране (в свёрнутой — нет: вернётся — проверит сразу)
  let timer = 0;
  let busy = false;
  function poll(soon = false) {
    clearTimeout(timer);
    if (!S.payWait) return;
    timer = setTimeout(tick, soon ? 1500 : 3000);
  }
  async function tick() {
    const W = S.payWait;
    if (!W || busy) return;
    if (Date.now() - W.at > WAIT_MS) { S.payWait = null; if (waitOpen()) closeSheet(); return; }
    if (document.hidden) return poll(); // свёрнуто — ждём возвращения (visibilitychange)
    busy = true;
    let r = null;
    try { r = await api('pay/status', { order: W.order }, { silent: true }); } catch {}
    busy = false;
    if (S.payWait !== W) return;
    if (!r || r.status === 'wait') return poll();
    S.payWait = null;
    await done(W, r);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.payWait) poll(true); });

  // ответ сервера пришёл окончательный: оплачено — сцена; нет — почему
  async function done(W, r) {
    const wasOpen = waitOpen();
    if (r.status === 'paid') {
      if (wasOpen) closeSheet();
      haptic?.('success');
      if (W.to) await ctx.giftSent(W.id, W.who || { id: W.to, nick: '' });
      else await ctx.packScene(W.id, W.iskry);
      S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
      render();
      if (!W.to && S.me?.claims?.length) ctx.openClaims();
      return;
    }
    const why = reasonText(r.reason);
    const text = r.status === 'conflict' ? $t('Оплата пришла, но этот набор уже есть — деньги вернём')
      : r.status === 'review' ? $t('Проверяем оплату вручную — если покупка не придёт за 10 минут, напиши в поддержку')
      : r.status === 'refunded' ? $t('Деньги за эту оплату вернули')
      : `${$t('Оплата не прошла')}${why ? `: ${why}` : ''}`;
    if (wasOpen) {
      // в окне заголовок уже говорит «не прошла» — в тексте: почему (если провайдер сказал) и что делать
      const body = r.status === 'failed' ? `${why ? `<b>${esc(why[0].toUpperCase() + why.slice(1))}.</b> ` : ''}${$t('Деньги не списаны — попробуй ещё раз или выбери другой способ.')}` : esc(text);
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="qt-head"><h2>${r.status === 'failed' ? $t('Оплата не прошла') : $t('Оплата')}</h2></div>
        <div class="pm-wait">${IC(r.status === 'failed' ? 'lock' : 'lifebuoy')}<p>${body}</p></div>
        ${r.status === 'failed' ? `<button class="btn primary block" data-a="payRetry" data-id="${esc(W.id)}"${W.to ? ` data-to="${W.to}"` : ''}>${$t('Попробовать снова')}</button>` : ''}
        <button class="btn block" data-a="closeSheet">${$t('Закрыть')}</button>`);
      sheetClass();
    } else if (r.status !== 'failed' || !W.silent) toast(text, r.status === 'failed');
  }
  // причины отказа ЮKassa (cancellation_details.reason) — по-человечески; остальные — без подробностей
  function reasonText(code) {
    return ({
      insufficient_funds: $t('на карте не хватает денег'),
      card_expired: $t('у карты истёк срок'),
      expired_on_confirmation: $t('время на оплату вышло'),
      '3d_secure_failed': $t('банк не подтвердил оплату'),
      call_issuer: $t('банк отклонил оплату'),
      general_decline: $t('банк отклонил оплату'),
      payment_method_restricted: $t('банк отклонил оплату'),
      fraud_suspected: $t('банк отклонил оплату'),
      country_forbidden: $t('карта этой страны не принимается'),
      canceled_by_merchant: $t('оплата отменена'),
      payment_method_limit_exceeded: $t('превышен лимит по карте'),
    })[code] || '';
  }

  // после перезапуска игры: заказ ещё ждёт оплату (me.pay.wait) — продолжаем ждать молча, сцену покажем, когда дойдёт
  function resume() {
    const id = S.me?.pay?.wait;
    if (!id || S.payWait) return;
    S.payWait = { order: id, id: '', to: null, at: Date.now(), iskry: 0, silent: true, who: null };
    // что за заказ — узнаем из первого ответа
    (async () => {
      let r = null;
      try { r = await api('pay/status', { order: id }, { silent: true }); } catch {}
      const W = S.payWait;
      if (!W || W.order !== id) return;
      if (!r) { S.payWait = null; return; }
      Object.assign(W, { id: r.pack, to: r.to || null, m: r.provider, via: r.via, url: r.url,
        iskry: (() => { const p = packOf(r.pack); return p ? (p.iskry || 0) * (p.double && !r.to ? 2 : 1) : 0; })(),
        who: r.to ? ctx.giftWho(r.to) : null });
      if (r.status === 'wait') return poll();
      S.payWait = null;
      if (r.status === 'paid') await done(W, r);
    })();
  }

  const handlers = {
    payStars: (d) => { closeSheet(); return ctx.buyStars(d.id); },
    payGo: (d) => go(d),
    // строка lava.top (рубли или доллары): раскрыть способы под ней; раскрыта одна — вторая сворачивается
    payFold: (d) => { S.payOpen = S.payOpen === d.k ? null : d.k; repaint(); },
    payMail: () => { S.payGo = null; askMail(''); },
    payMailGo: async () => {
      const el = document.querySelector('input[data-paymail]');
      const v = String(el?.value || '').trim();
      const err = document.querySelector('.pm-err');
      if (!EMAIL_RE.test(v)) {
        if (err) { err.hidden = false; err.textContent = $t('Проверь почту — в ней ошибка'); }
        el?.focus();
        return;
      }
      if (!S.payGo) { // «Изменить» почту без оплаты: сервер запоминает её (pay/email), окно способов — снова
        try { await api('pay/email', { email: v }); } catch { return; }
        toast($t('Почта для чека сохранена'));
        return repaint();
      }
      await create(v);
    },
    payBack: () => { S.payGo = null; repaint(); },
    payAgain: () => openPage(S.payWait?.url),
    payCheck: () => { if (S.payWait) { const b = document.querySelector('.pm-check'); if (b) b.disabled = true; tick().finally(() => { if (b) b.disabled = false; }); } },
    payCancel: async () => {
      const W = S.payWait;
      S.payWait = null;
      clearTimeout(timer);
      closeSheet();
      if (W) await api('pay/cancel', { order: W.order }, { silent: true }).catch(() => {});
    },
    payRetry: (d) => (d.to ? ctx.giftAsk(d.id, Number(d.to)) : pick(d.id)),
  };

  // для star-gift.js: способы оплаты в окне «Подарить?»; '' — денег нет (там остаётся кнопка звёзд)
  const giftOpts = (p, to) => { if (!on()) return ''; S.payPick = { id: p.id, to }; return optsHtml(p, to); };

  return { handlers, on, pick, resume, giftOpts };
}
