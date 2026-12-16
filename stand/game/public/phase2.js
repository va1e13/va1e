import * as fx from '/fx.js';
import { $t, plural as i18nPlural, locale, lang } from '/i18n.js';
import { emblemHtml } from '/guild.js'; // эмблема гильдии в «Лидерах» → «Гильдии» (с 19.11.2026 — картинка)
import { seasonLook } from '/cosmetics.js'; // фон шапки пропуска и щит — свои у каждого сезона (26.11.2026)
import { PROFILE_BGS, SHOWCASES } from '/cosmetics.js'; // фон профиля и витрина из набора акции (26.11.2026)

// Интерфейс второй фазы: друзья, обмен, перековка, сезон и пропуск, лидеры, карточка игрока.
// Всё общее (состояние, запросы, карты, окна) приходит из app.js через ctx.

export function createPhase2(ctx) {
  const { S, api, render, openSheet, closeSheet, cardHtml, wfCard = () => '', tfReady = () => false, avatarHtml, playerAva = (p) => avatarHtml(p.avatar), playerAvaCard = (p, o) => cardHtml(p.avatar, o), myAva = () => ({ avatar: S.me.profile.avatar }), esc, fmt, fmtLeft, ICON, toast, now, IN_TG, tg, openBattle, rIdx, islandArt, claimFx = () => {}, skel = () => $t('<div class="muted">Загрузка…</div>'), shareCard = null, shareSeason = null, animIn = () => {}, tabDir = () => 0, hsArrows = () => '', nextMskMidnight = () => now() + 864e5, titlePlate = (k, n) => `<span class="pp2-title"><span>${n}</span></span>`, champTag = () => '', frameFx = () => '', shortName = (n) => String(n).split(' ')[0] } = ctx;
  const $ = (sel) => document.querySelector(sel);
  const label = (r) => S.roster.rarity[r].label;
  const RAR = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  // Кнопка «Открыть премиум» в окне сезона: цена — как в магазине (app.js priceRub; `premiumRub` в season.js): с 20.11.2026
  // у русского игрока рубли, с 26.11.2026 снова звёзды у всех. Нажатие — как было: окно «Как оплатить?» или счёт Telegram
  const passBuyBtn = (v) => {
    const rub = ctx.priceRub ? ctx.priceRub({ rub: v.premiumRub }) : '';
    const txt = $t('Открыть премиум · {0}', rub || v.premiumStars);
    return `<button class="btn gold block star-price ss-buy-go" data-a="buyPack" data-id="pass" aria-label="${rub ? txt : $t('Открыть премиум · {0}', `${v.premiumStars} Stars`)}">${txt}${rub ? '' : `<span aria-hidden="true">${ICON.star}</span>`}</button>`;
  };
  // сердце лайка — значок набора visuals/icons (17.11.2026, «все значки во вкладке профиля… сгень новые»)
  const heart = '<img class="ic-img ic-inl" src="/visuals/icons/like.webp?v=2" alt="" width="160" height="160" decoding="async">';
  const trophySm = '<img class="ic-img ic-inl" src="/visuals/icons/trophy.webp?v=2" alt="" width="160" height="160" decoding="async">';

  // Награда по частям: у каждой подпись и значок. Строкой («700 искр + 3 крутки баннера») — rewardText,
  // фишками со значками (награда за остров в окне сезона) — rewardPills.
  function rewardParts(r) {
    const out = [];
    if (!r) return out;
    if (r.iskry) out.push([`${fmt(r.iskry)} ${plural(r.iskry, 'искра', 'искры', 'искр')}`, () => RWS(r.iskry)]);
    if (r.ticketsStd) out.push([`${r.ticketsStd} ${plural(r.ticketsStd, 'крутка', 'крутки', 'круток')}`, () => RW('ticket-std')]);
    if (r.ticketsVerse) out.push([`${$t('{0} {1} баннера', r.ticketsVerse, plural(r.ticketsVerse, 'крутка', 'крутки', 'круток'))}`, () => RW('ticket-verse')]);
    if (r.pick) {
      const c = fx.RARITY_COLOR[r.pick.rarity];
      out.push(r.pick.full ? [`${$t('{0} на выбор', label(r.pick.rarity))}`, () => ICON.cardOf(c)] : [`${$t('{0} оск. {1}', r.pick.count || 1, label(r.pick.rarity))}`, () => ICON.shardOf(c)]);
    }
    if (r.essence) out.push([`${$t('{0} эссенции', r.essence)}`, () => ICON.essence]);
    if (r.frame) out.push([$t('рамка'), () => RW('frame')]);
    return out;
  }
  const rewardText = (r) => rewardParts(r).map(([t]) => t).join(' + ');
  const rewardPills = (r) => rewardParts(r).map(([t, ic]) => `<span class="ux-rw"><i>${ic()}</i>${t}</span>`).join('');

  // ---------------- профиль: вкладки ----------------
  function badgeCount() {
    const b = S.me.badges || {};
    return (b.requests || 0) + (b.gifts || 0) + (b.trades || 0);
  }
  function profileTabs() {
    const n = badgeCount();
    return `<div class="tabs" data-tabs="prof"><button class="${S.profTab !== 'friends' && S.profTab !== 'leaders' ? 'on' : ''}" data-a="profTab" data-t="me">${$t('Профиль')}</button>
      <button class="${S.profTab === 'friends' ? 'on' : ''}" data-a="profTab" data-t="friends">${$t('Друзья')}${n ? '<i class="tab-dot" aria-hidden="true"></i>' : ''}</button>
      <button class="${S.profTab === 'leaders' ? 'on' : ''}" data-a="profTab" data-t="leaders">${$t('Лидеры')}</button>${SETTINGS_BTN()}</div>`;
  }
  // Настройки — шестерёнка справа в ряду вкладок раздела (18.11.2026, оценка верхней полосы, п. 2: из полосы она забирала 36 px
  // у ника; рядом с карандашом в паспорте отняла бы их у ника там же). Видна во всех трёх разделах профиля.
  // Значок — из набора visuals/icons (Nano Banana Pro, п. 3: «как чат и почта»)
  const SETTINGS_BTN = () => `<button type="button" class="prof-set" data-a="openSettings" aria-label="${$t('Настройки')}"><img class="gear-ic" src="/visuals/icons/gear.webp?v=2" alt="" width="160" height="160" decoding="async"></button>`;

  // ---------------- друзья ----------------
  // Ответ пришёл, на экране заготовка — render() без входа: идёт вход страницы — render сам доиграет его с того же места (ENTER),
  // вход кончился — просто подставит данные. До 20.11.2026 здесь было render(!!S.subEnter): ответ позже 0,9 с (медленная сеть,
  // тестовый бот) запускал вход заново — страница вместе с рядом «Профиль / Друзья / Лидеры» гасла и въезжала второй раз
  // (хозяин игры: «когда открываешь страницу лидеры смещение влево идет»). Так же — loadLeaders.
  async function loadFriends() {
    try { S.friends = await api('friends'); if (S.tab === 'profile' && S.profTab === 'friends') { render(); S.subEnter = false; } } catch {}
  }
  const mini = (id) => `<div class="mini" style="width:44px">${cardHtml(id, { preview: true, noVerse: true })}</div>`;

  // значки раздела друзей — набор visuals/icons (17.11.2026, «все значки во вкладке профиля… сгень новые»): конверт с подарками,
  // заявка в друзья, обмен; подарок другу — значок подарка (GIFT_IC)
  const ENVELOPE = '<img src="/visuals/icons/letter.webp?v=2" alt="" width="160" height="160">';
  const ICON_ADD = '<img src="/visuals/icons/friend-add.webp?v=2" alt="" width="160" height="160">';
  const ICON_SWAP = '<img src="/visuals/icons/trade.webp?v=2" alt="" width="160" height="160">';
  const GIFT_IC = '<img class="ic-img" src="/visuals/icons/gift.webp?v=2" alt="" width="160" height="160" decoding="async">'; // подарок другу (разбор «Друзей», п. 4)
  // остров по трофеям (как на сервере: последний, чей порог не выше трофеев)
  const islOf = (t) => { const L = S.roster.islands || []; let n = ''; for (const x of L) if ((t || 0) >= x.from) n = x.name; return n; };
  // пустой экран: проводница со своей картинкой, заголовок, подсказка и кнопка, что сделать дальше
  const emptyGuide = (img, title, text, btn = '', sm = false) => `<div class="eg2 ${sm ? 'sm' : ''}"><img src="/visuals/empty/${img}.webp" alt="" width="512" height="512" loading="lazy" decoding="async">
    <div class="eg2-txt"><b>${title}</b><p>${text}</p>${btn}</div></div>`;
  // когда был в игре: «в сети» — последние 5 минут
  const seenText = (t) => {
    const d = now() - (t || 0);
    if (d < 5 * 60e3) return $t('в сети');
    if (d < 3600e3) return `${$t('был {0} мин назад', Math.floor(d / 60e3))}`;
    if (d < 86400e3) return `${$t('был {0} ч назад', Math.floor(d / 3600e3))}`;
    const n = Math.floor(d / 86400e3);
    return `${$t('был {0} {1} назад', n, plural(n, 'день', 'дня', 'дней'))}`;
  };
  // условия обмена — подсказка по нажатию на ромбики дружбы и «?» в окне обмена (разбор «Друзей», п. 10: мелкого текста внизу нет)
  const tradeRules = () => $t('Обмен открывается через {0} {1} дружбы, когда у обоих {2}-й уровень и 2-й остров. Меняются только осколки одной редкости, 1 к 1. Осколки из наград обучения, Пути новичка и за друзей обменять нельзя.', S.roster.trade.friendDays, plural(S.roster.trade.friendDays, 'день', 'дня', 'дней'), S.roster.trade.minLevel);
  // строка друга (разбор «Друзей» 17.11.2026): аватар с точкой «в сети», ник, титул мелко, кубки и остров значком; подарок — значком
  // подарка и «+10» (п. 4), под ним — когда был в игре (в нижней строке на 360 px не помещалось); внизу — пока до обмена меньше
  // недели дружбы, ромбики (нажатие — условия), потом сразу «Обмен» или чего не хватает (п. 6)
  function friendRow(p, k) {
    const gi = S.roster.friendsCfg.giftIskry;
    const gift = p.giftSent ? `<span class="gift-sent">${$t('{0}подарено', CHECK)}</span>`
      : `<button class="gift-b big" data-a="giftSend" data-id="${p.id}" aria-label="${$t('Подарить {0} {1}', gi, plural(gi, 'искра', 'искры', 'искр'))}">${GIFT_IC}<span>+${gi}</span></button>`;
    const tr = S.roster.trade, need = tr.friendDays;
    const days = p.since ? Math.min(need, Math.floor((now() - p.since) / 86400e3)) : 0;
    const on = now() - (p.lastSeen || 0) < 5 * 60e3;
    const isl = p.island ?? Math.max(0, (S.roster.islands || []).findLastIndex((x) => p.trophies >= x.from));
    const lvOk = S.me.level >= tr.minLevel && (p.level || 0) >= tr.minLevel;
    // остров — лучший за всё время (islandGot у себя, islandEver у друга): сброс сезона обмен не закрывает; старый сервер — нынешний
    const islOk = Math.max(S.me.island?.index || 0, S.me.stats?.island || 0, S.me.islandGot || 0) >= tr.minIsland && Math.max(isl, p.islandEver || 0) >= tr.minIsland;
    const bond = days < need
      ? `<span class="fr2-pips" data-a="profTip" data-tip="${esc(tradeRules())}">${Array.from({ length: need }, (_, i) => `<i class="${i < days ? 'on' : ''}"></i>`).join('')}</span><small>${$t('дружба {0} из {1} дн.', days, need)}</small>`
      : lvOk && islOk ? `<button class="btn fr2-trade" data-a="tradeOpen" data-id="${p.id}">${ICON_SWAP}<span>${$t('Обмен')}</span></button>`
        : `<small class="fr2-wait" data-a="profTip" data-tip="${esc(tradeRules())}">${!lvOk ? $t('обмен — с {0}-го уровня у обоих', tr.minLevel) : $t('обмен — со 2-го острова у обоих')}</small>`;
    return `<div class="fr2" data-a="playerOpen" data-id="${p.id}" style="--k:${k}">
      <div class="fr2-ava"><div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}</div><i class="fr2-dot ${on ? 'on' : ''}"></i></div>
      <div class="fr2-main">
        <div class="fr2-nick ${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</div>
        ${p.title ? `<span class="fr2-title">${esc(p.title)}</span>` : ''}
        <div class="fr2-meta"><span class="fr2-tro"><img src="/visuals/icons/trophy.webp?v=2" alt="">${fmt(p.trophies)}</span><span class="fr2-isl" title="${esc(islOf(p.trophies))}"><i style="background-image:url('${islandArt(isl)}')"></i></span></div>
      </div>
      <div class="fr2-side">${gift}<small class="fr2-seen ${on ? 'on' : ''}">${seenText(p.lastSeen)}</small></div>
      <div class="fr2-bond">${bond}</div>
    </div>`;
  }
  // окно «Добавить друга» (разбор «Друзей», п. 1 и 9): поле ника или кода, свой код фишкой «скопировать», «Позвать по ссылке» —
  // приглашённый сразу станет другом; ниже — кому заявка ещё не принята
  function addFriendHtml() {
    const F = S.friends || { code: S.me.id, outgoing: [] };
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Добавить друга')}</h2>
      <div class="reflink fa-row"><input class="field" id="friendq" placeholder="${$t('Ник или код друга')}"><button class="btn primary" data-a="friendAdd">${$t('Добавить')}</button></div>
      <div class="fa-code"><span>${$t('Твой код')}</span><button class="fa-chip" data-a="copyCode" data-code="${F.code}"><b>${F.code}</b><small>${$t('скопировать')}</small></button></div>
      <button class="btn block fa-share" data-a="shareRef">${$t('Позвать по ссылке')}</button>
      <div class="small muted fa-note">${$t('Приглашённый по ссылке сразу станет другом')}</div>
      ${F.outgoing?.length ? `<div class="small muted fa-wait">${$t('Ждут ответа: {0}', F.outgoing.map((x) => `${esc(x.nick)} <a data-a="friendDecline" data-id="${x.id}" style="color:var(--accent)">${$t('отменить')}</a>`).join(', '))}</div>` : ''}`;
  }
  function friendsPage() {
    if (!S.friends) { if (!S.pv) loadFriends(); return skel('rows'); }
    const F = S.friends, T = F.trades;
    const gi = S.roster.friendsCfg.giftIskry;
    const row = (p, right = '') => `<div class="lb" data-a="playerOpen" data-id="${p.id}"><div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}</div>
      <div class="grow"><div class="${p.nickColor ? 'nick-color' : ''}" style="font-weight:600">${esc(p.nick)}</div>
      <div class="small muted fr-req-meta">${fmt(p.trophies)} ${trophySm}${p.island !== undefined ? `<i class="fr-req-isl" style="background-image:url('${islandArt(p.island)}')" title="${esc(islOf(p.trophies))}"></i>` : ''}</div></div>${right}</div>`;
    // п. 8: обмен — две карты с «получишь / отдашь» и именами, между ними значок обмена; комиссия и срок — тихой строкой
    const card = (id) => `<span class="tro-card">${cardHtml(id, { preview: true, noVerse: true })}</span>`;
    const offer = (t, incoming) => {
      const get = incoming ? t.give : t.want, give = incoming ? t.want : t.give;
      return `<div class="tro">
        <div class="tro-h">${incoming ? $t('<b>{0}</b> предлагает обмен', esc(t.fromNick)) : $t('<b>{0}</b> — ждёт ответа', esc(t.toNick))}</div>
        <div class="tro-deal"><div class="tro-c">${card(get)}<small>${$t('получишь')}</small><b>${esc(S.CARDS[get]?.name || '')}</b></div>
          <i class="tro-sw" aria-hidden="true">${ICON_SWAP}</i>
          <div class="tro-c">${card(give)}<small>${$t('отдашь')}</small><b>${esc(S.CARDS[give]?.name || '')}</b></div></div>
        <div class="tro-foot"><small>${$t('комиссия {0} {1} · ещё {2}', t.fee, plural(t.fee, 'искра', 'искры', 'искр'), fmtLeft(t.expiresAt - now()))}</small>
          ${incoming ? `<button class="btn primary" data-a="tradeAccept" data-id="${t.id}">${$t('Принять')}</button><button class="btn tro-no" data-a="tradeDecline" data-id="${t.id}" aria-label="${$t('Отказать')}">✕</button>`
            : `<button class="btn" data-a="tradeDecline" data-id="${t.id}">${$t('Отменить')}</button>`}</div>
      </div>`;
    };
    // п. 7: кому сегодня ещё не подарено — первыми (внутри — по последнему заходу, как сортирует сервер)
    const list = F.friends.slice().sort((a, b) => Number(a.giftSent) - Number(b.giftSent));
    const toGift = F.friends.filter((p) => !p.giftSent).length;
    // п. 5: подарки — золотая «Забрать +N» (награды у нас золотые), строка — сколько ещё можно сегодня
    const take = Math.min(F.gifts, F.giftsLeft) * gi;
    // забрать сегодня уже нельзя (10 в сутки) — без числа на конверте и без нажатия: иначе метка звала, а нажатие отвечало ошибкой (30.11.2026)
    const giftsDone = F.giftsLeft <= 0;
    const gifts = F.gifts ? `<div class="panel gf-panel${giftsDone ? ' gf-done' : ''}"${giftsDone ? '' : ' data-a="giftsClaim"'}><i class="gf-mini" aria-hidden="true">${ENVELOPE}${giftsDone ? '' : `<b>${F.gifts}</b>`}</i><div class="grow"><b>${$t('Подарки от друзей')}</b><div class="small muted">${F.giftsLeft > 0 ? $t('ещё {0} {1} сегодня', F.giftsLeft, plural(F.giftsLeft, 'подарок', 'подарка', 'подарков')) : $t('на сегодня всё — приходи завтра')}</div></div>${F.giftsLeft > 0 ? `<span class="btn gold gf-take">${$t('Забрать')} <span class="gf-sum">${ICON.sparkN(take)}+${fmt(take)}</span></span>` : ''}</div>` : '';
    const requests = F.incoming.length ? `<div class="panel"><h3><span class="h-ic">${ICON_ADD}</span>${$t('Заявки в друзья')} <small class="h-count">${F.incoming.length}</small></h3>${F.incoming.map((p) => row(p, `<button class="btn primary" style="padding:7px 10px" data-a="friendAccept" data-id="${p.id}">${$t('Принять')}</button><button class="btn" style="padding:7px 10px" data-a="friendDecline" data-id="${p.id}">✕</button>`)).join('')}</div>` : '';
    const tradesIn = T.incoming.length ? `<div class="panel"><h3><span class="h-ic">${ICON_SWAP}</span>${$t('Предложения обмена')} <small class="h-count">${T.incoming.length}</small></h3>${T.incoming.map((t) => offer(t, true)).join('')}</div>` : '';
    const tradesOut = T.outgoing.length ? `<div class="panel"><h3><span class="h-ic">${ICON_SWAP}</span>${$t('Твои предложения')}</h3>${T.outgoing.map((t) => offer(t, false)).join('')}</div>` : '';
    // п. 11: без друзей — проводница с «Позвать друга» и поле ника прямо здесь
    if (!F.friends.length) {
      return `${gifts}${requests}${tradesIn}
      <div class="panel">
        <h3>${$t('Друзья')} <small>${F.friends.length} / ${F.max}</small></h3>
        ${emptyGuide('friends', $t('Друзей пока нет'), $t('Добавь друга по нику или позови по ссылке: друзья дарят искры, а через неделю можно меняться осколками.'), $t('<button class="btn primary" data-a="shareRef">Позвать друга</button>'))}
        <div class="reflink fa-row fr-empty-add"><input class="field" id="friendq" placeholder="${$t('Ник или код друга')}"><button class="btn primary" data-a="friendAdd">${$t('Добавить')}</button></div>
        ${F.outgoing.length ? `<div class="small muted" style="margin-top:8px">${$t('Ждут ответа: {0}', F.outgoing.map((p) => `${esc(p.nick)} <a data-a="friendDecline" data-id="${p.id}" style="color:var(--accent)">${$t('отменить')}</a>`).join(', '))}</div>` : ''}
      </div>${tradesOut}`;
    }
    // п. 1: сверху дела — подарки, заявки, обмены (когда есть), ниже список; «Добавить» — «+» в шапке списка (окно), п. 3 — «Подарить всем»
    return `${gifts}${requests}${tradesIn}
      <div class="panel fr-panel">
        <h3>${$t('Друзья')} <small>${F.friends.length} / ${F.max}</small><button class="fr-add" data-a="friendAddOpen" aria-label="${$t('Добавить друга')}">+</button></h3>
        ${toGift ? `<button class="btn primary block fr-giftall" data-a="giftAll">${GIFT_IC}<span>${$t('Подарить всем · {0}', toGift)}</span></button>` : ''}
        <div class="fr2-list">${list.map((p, k) => friendRow(p, k)).join('')}</div>
        ${F.outgoing.length ? `<div class="small muted" style="margin-top:8px">${$t('Ждут ответа: {0}', F.outgoing.map((p) => `${esc(p.nick)} <a data-a="friendDecline" data-id="${p.id}" style="color:var(--accent)">${$t('отменить')}</a>`).join(', '))}</div>` : ''}
      </div>${tradesOut}`;
  }

  // гильдия в паспорте — своём и чужом (19.11.2026, хозяин игры: «добавь чтобы в профиле писался клан и можно было его
  // просмотреть»): строка под шапкой — значок (у гильдии 10-го уровня — с золотой подложкой, как в списках), имя, «гильдия ·
  // ур. N» и роль; attrs — что делает нажатие (чужой — карточка гильдии gOpen, свой профиль — вкладка «Гильдия»)
  const guildTag = (g, attrs) => {
    const cfg = S.roster.guild, gold = cfg?.title && g.level >= cfg.title.level;
    const role = { leader: $t('глава'), deputy: $t('заместитель') }[g.role];
    return `<button class="pp2-guild" ${attrs}><i class="ux-g-em${gold ? ' gold' : ''}">${emblemHtml(g.emblem)}</i>
      <span class="grow"><b>${esc(g.name)}</b><small>${$t('гильдия · ур. {0}', g.level)}${role ? ` · ${role}` : ''}</small></span><i class="pp2-guild-go" aria-hidden="true">›</i></button>`;
  };

  // Приглашение в гильдию письмом (22.11.2026, server/game/guild-invite.js): смотрит глава или заместитель, а игрок без
  // гильдии — в ответе player поле invite { can, why?, sent? }. Кнопка со значком своей гильдии: можно — «Пригласить в
  // гильдию»; позван и письмо ждёт — «Позван · ждёт ответа»; нельзя — кнопка погашена, причина строкой под ней; позван давно
  // (больше sameDays дней) — «Позвать ещё раз». Нажатие — guild/invite, уведомление, кнопка меняется на месте (карточку не
  // перерисовываем: открытая из общего чата, она закрывается обратно в чат — S.wcReturn в app.js держится за это окно).
  const PP_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.4 4.3L19 7.2" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function guildInviteHtml(p) {
    const v = p.invite, g = S.me?.guild;
    if (!v || !g) return '';
    const emb = `<i class="ux-g-em" aria-hidden="true">${emblemHtml(g.emblem)}</i>`;
    const until = v.sent ? new Date(v.sent.until).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '';
    if (v.sent && (!v.can || v.just)) {
      return `<div class="pp-ginv-w"><button class="btn pp-ginv sent${v.just ? ' pop' : ''}" disabled>${emb}<span class="pp-two"><b>${$t('Позван · ждёт ответа')}</b><small>${$t('письмо — до {0}', until)}</small></span><i class="pp-ginv-ok">${PP_CHECK}</i></button></div>`;
    }
    if (!v.can) {
      return `<div class="pp-ginv-w"><button class="btn pp-ginv" disabled>${emb}<span class="pp-two"><b>${$t('Пригласить в гильдию')}</b><small>«${esc(g.name)}»</small></span></button><p class="pp-ginv-why">${esc(v.why || '')}</p></div>`;
    }
    return `<div class="pp-ginv-w"><button class="btn pp-ginv" data-a="ppGuildInvite" data-id="${p.id}">${emb}<span class="pp-two"><b>${v.sent ? $t('Позвать ещё раз') : $t('Пригласить в гильдию')}</b><small>${v.sent ? $t('прошлое письмо ждёт ответа') : $t('«{0}» · письмом в почту', esc(g.name))}</small></span><img class="pp-ginv-go" src="/visuals/icons/mail.webp?v=2" alt="" width="160" height="160" decoding="async"></button></div>`;
  }

  // ---------------- карточка игрока ----------------
  async function openPlayer(id) {
    const p = await api('player', { id });
    S.player = p;
    // действия (разбор 18.11.2026): по две в строке — лайк значком с числом и главное действие, ниже «Против ИИ» и «Обмен»;
    // «Удалить из друзей» — тихой строкой в конце карточки и со вторым нажатием (сразу удаляло, стояло крупной кнопкой рядом с «Обменом»)
    const BI = (n) => `<img class="pp-bi" src="/visuals/icons/${n}.webp?v=2" alt="" draggable="false">`;
    let acts = '';
    if (!p.me) {
      const like = `<button class="btn pp-like" data-a="likePlayer" data-id="${p.id}" ${p.liked ? 'disabled' : ''} aria-label="${$t('Лайк')}">${heart}<b>${p.likes}</b></button>`;
      if (p.friend) {
        const ready = !p.tradeReadyAt || p.tradeReadyAt <= now();
        // живой бой — с самим другом в реальном времени (app.js duelInvite); дружеский — против его команды под ИИ
        acts = `<div class="pp-acts">${like}<button class="btn primary" data-a="duelLive" data-id="${p.id}">${BI('swords')}<span>${$t('Живой бой')}</span></button></div>
          <div class="pp-acts two"><button class="btn" data-a="duel" data-id="${p.id}">${BI('task-battles')}<span>${$t('Против ИИ')}</span></button>
          <button class="btn" data-a="tradeOpen" data-id="${p.id}" ${ready ? '' : 'disabled'}>${BI('trade')}${ready ? `<span>${$t('Обмен')}</span>` : `<span class="pp-two"><b>${$t('Обмен')}</b><small>${$t('через {0} дн.', Math.ceil((p.tradeReadyAt - now()) / 86400e3))}</small></span>`}</button></div>`;
      } else {
        const add = p.theyAsked ? `<button class="btn primary" data-a="friendAccept" data-id="${p.id}">${BI('friend-add')}<span>${$t('Принять заявку')}</span></button>`
          : p.requested ? `<button class="btn" disabled>${BI('friend-add')}<span>${$t('Заявка отправлена')}</span></button>`
          : `<button class="btn primary" data-a="friendAddId" data-id="${p.id}">${BI('friend-add')}<span>${$t('В друзья')}</span></button>`;
        acts = `<div class="pp-acts">${like}${add}</div>`;
      }
    }
    // Карточка игрока: шапка с его островом, большая карта-аватар с кольцом по уровню, витрина с его уровнями и звёздами (а не твоими),
    // Сила команды стоит перед кнопками вызова, статистика разделена на бои и коллекцию.
    const isl = Math.max(0, S.roster.islands.findLastIndex((i) => p.trophies >= i.from));
    const scene = fx.islandScene(isl);
    const tier = p.level >= 30 ? 4 : p.level >= 20 ? 3 : p.level >= 10 ? 2 : p.level >= 5 ? 1 : 0;
    const online = p.lastSeen && now() - p.lastSeen < 5 * 60e3;
    // «был N назад», как в строке друга: прежнее «в игре N назад» путалось с «в игре N дней»
    const seen = p.lastSeen ? seenText(p.lastSeen) : '';
    // сколько игрок в игре — по календарю, как «в игре с …» своего профиля (пришёл вчера вечером — сегодня второй день)
    const age = p.createdAt ? (() => { const d0 = new Date(p.createdAt), d1 = new Date(now()); d0.setHours(0, 0, 0, 0); d1.setHours(0, 0, 0, 0);
      return Math.max(1, Math.round((d1 - d0) / 864e5) + 1); })() : 0;
    const own = (c) => cardHtml(c.id, c.unlocked ? { unit: { beauty: c.stats.beauty, stars: c.stars, alt: c.art === 2 ? 1 : 0 }, noVerse: true } : { preview: true, noVerse: true });
    const winRate = p.battles ? Math.round((p.wins / p.battles) * 100) : 0;
    const I = S.roster.islands, cur = I[isl], next = I[isl + 1];
    const PI = (n) => `<img class="pi-img" src="/visuals/icons/${n}.webp?v=2" alt="" draggable="false">`; // набор visuals/icons
    const ring = (v, inner, cls = '') => `<span class="ps-ring${cls ? ` ${cls}` : ''}" style="--p:${Math.max(0, Math.min(1, v)).toFixed(3)}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="19"/><circle class="val" cx="22" cy="22" r="19"/></svg><b>${inner}</b></span>`;
    const tile = (ic, val, lbl) => `<div class="ps-tile"><i class="ps-ic">${ic}</i><b>${val}</b><small>${lbl}</small></div>`;
    // Тот же паспорт, что в своём профиле: задник, лента титула, плашка кубков с островом, витрина на сцене, плитки.
    // фон профиля и витрина игрока из набора акции (26.11.2026, p.bg / p.stage — social.js playerCard): в карточке — квадратная
    // картинка фона (--ppbg-sq) и та же сцена витрины; стили — блок GOTH26 в skin.css
    const bgL = p.bg && Object.hasOwn(PROFILE_BGS, p.bg) ? PROFILE_BGS[p.bg] : null, stL = p.stage && Object.hasOwn(SHOWCASES, p.stage) ? SHOWCASES[p.stage] : null;
    openSheet(`<div class="pp pp-v2">
      <div class="panel pp2 wf-box${bgL ? ' pp-bg' : ''}"${bgL ? ` style="--ppbg:url('${bgL.img}');--ppbg-sq:url('${bgL.sq || bgL.img}')"` : ''}>
        <div class="pp2-top">
          <div class="prof-ava pp-ava tier-${tier}${p.frame ? ` pf pf-${p.frame}` : ''}"><i class="prof-ring" aria-hidden="true"></i>${frameFx(p.frame)}${playerAvaCard(p, { preview: true, noVerse: true, anim: true })}${wfCard(p)}</div>
          <div class="grow pp2-info">
            <button class="x pp-close" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
            <div class="pp2-nick ${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</div>
            ${p.champ ? `<div class="pp2-trow">${titlePlate(p.titleKey, esc(p.title))}${champTag(true)}</div>` : titlePlate(p.titleKey, esc(p.title))}
            <div class="pp2-lvl"><img src="/visuals/icons/level.webp?v=1" alt=""><b>${$t('Уровень {0}', p.level)}</b></div>
            ${seen ? `<div class="pp-meta">${online ? '<i class="pp-dot"></i>' : ''}${esc(seen)}</div>` : ''}
            <div class="pp-facts">${age ? `<span class="pp-fact" title="${$t('в игре с {0}', new Date(p.createdAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }))}">${BI('calendar')}<span>${$t('в игре {0} {1}', age, plural(age, 'день', 'дня', 'дней'))}</span></span>` : ''}${p.friend && p.since ? `<span class="pp-fact">${BI('friends')}<span>${$t('друзья с {0}', new Date(p.since).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }))}</span></span>` : ''}</div>
          </div>
        </div>
        ${p.guild ? guildTag(p.guild, `data-a="gOpen" data-id="${p.guild.id}"`) : ''}
        <div class="pp2-cup" style="--isl:url('/islands/${scene.id}.webp?v=${fx.islandV(scene.id)}')">
          <span class="pp2-cup-hop"><img class="pp2-cup-ic" src="/visuals/icons/trophy.webp?v=2" alt=""></span>
          <div class="grow pp2-cup-main">
            <div class="pp2-cup-n"><b>${fmt(p.trophies)}</b><small>${$t('трофеев')}</small><small class="best">${$t('лучшие {0}', fmt(p.best))}</small></div>
            <div class="pp2-cup-bar"><i style="--p:${next ? Math.max(0, Math.min(1, (p.trophies - cur.from) / (next.from - cur.from))).toFixed(3) : 1}"></i></div>
            <div class="pp2-cup-isl"><span>${esc(p.island)}</span>${next ? `<em>${$t('{0} · ещё {1}', esc(next.name), fmt(next.from - p.trophies))}</em>` : $t('<em>последний остров</em>')}</div>
          </div>
        </div>
        <div class="pp-team-power">${BI('swords')}<span>${$t('Сила команды')}</span> · <b>${fmt(p.power)}</b></div>
        ${acts}
        ${guildInviteHtml(p)}
      </div>
      ${p.showcase.length ? `<div class="panel pv2"><h3>${$t('Витрина')}</h3>
        <div class="pv2-stage pv2-moon${stL ? ' pv-st' : ''}"${stL ? ` style="--pvst:url('${stL.img}')"` : ''}>${[0, 1, 2].map((i) => `<div class="pv2-slot s${i}">${p.showcase[i] ? `<div class="pv2-fl">${own(p.showcase[i])}</div>` : ''}</div>`).join('')}</div></div>` : ''}
      <div class="panel ps2"><h3>${S.me?.abyss?.on ? $t('Арена и Бездна') : $t('Арена и испытания')}</h3>
        <div class="ps-grid">
          ${tile(PI('swords'), p.battles ? $t('{0}% побед', winRate) : '—', p.battles
            ? $t('{0} из {1} {2}', fmt(p.wins), fmt(p.battles), plural(p.battles, 'боя', 'боёв', 'боёв'))
            : $t('Боёв пока нет'))}
          ${tile(PI('flame'), p.bestStreak || 0, $t('лучшая серия'))}
          ${S.me?.abyss?.on
    ? tile(PI('star-gold'), p.abyssBest ? `${p.abyssBest} <span class="ps-u">/ ${S.me.abyss.max}</span>` : '—', $t('Бездна · побед {0}', fmt(p.abyssWins || 0)).replace(/ (?=\S+$)/, '\u00a0'))
    : tile(PI('boss-move'), p.trialBest ? `${['I', 'II', 'III', 'IV', 'V'][p.trialBest - 1]} <span class="ps-u">${$t('ступень')}</span>` : '—', $t('Испытания · побед {0}', fmt(p.trialWins || 0)))}
        </div>
        <h3>${$t('Коллекция')}</h3>
        <div class="ps-grid">
          ${tile(ring(p.total ? p.collection / p.total : 0, `${Math.round(p.total ? (p.collection / p.total) * 100 : 0)}%`), `${p.collection} / ${p.total}`, $t('коллекция'))}
          ${p.legendary ? tile(ring(p.legendary[1] ? p.legendary[0] / p.legendary[1] : 0, '<img class="ps-ri" src="/visuals/icons/rarity-legendary.webp?v=1" alt="">', 'ps-leg'), `${p.legendary[0]} / ${p.legendary[1]}`, 'Legendary') : ''}
          ${p.mythic ? tile(ring(p.mythic[1] ? p.mythic[0] / p.mythic[1] : 0, '<img class="ps-ri" src="/visuals/icons/rarity-mythic.webp?v=1" alt="">', 'ps-myth'), `${p.mythic[0]} / ${p.mythic[1]}`, 'Mythic') : ''}
        </div>
      </div>
      ${p.friend ? `<button class="pp-unfriend" data-a="friendRemoveAsk" data-id="${p.id}">${$t('Удалить из друзей')}</button>` : ''}
    </div>`);
    const ava = $('.pp-ava');
    if (ava && (p.avatar || p.photo)) fx.tilt(ava);
    // длинный титул: плашку подгоняет app.js (fitTitles — сам, по появлению в DOM): в узкой колонке рядом с рамкой-образом
    // (113–130 px) она ужимается на месте
  }

  // ---------------- обмен ----------------
  async function openTrade(friendId, rarity) {
    const o = await api('trade/options', { id: friendId, rarity });
    S.trade = { friendId, rarity, give: null, want: null, o };
    renderTrade();
  }
  // Обмен: сверху «сделка» — что отдаёшь ⇄ что получаешь, ниже выбор редкости и две сетки осколков.
  function renderTrade() {
    const t = S.trade, o = t.o;
    const grid = (list, side) => list.length
      ? `<div class="grid tr-grid">${list.map((x) => `<div data-a="tradePick" data-side="${side}" data-id="${x.id}" class="pickable ${t[side] === x.id ? 'pick' : ''}">${cardHtml(x.id, { preview: true, noVerse: true })}<span class="tr-n">×${x.n}</span></div>`).join('')}</div>`
      : emptyGuide('shards', $t('Пусто'), $t('Свободных осколков этой редкости нет.'), '', true);
    const slot = (id, label) => `<div class="tr-slot ${id ? 'on' : ''}">${id ? cardHtml(id, { preview: true, noVerse: true }) : '<div class="tr-ph">?</div>'}<small>${label}</small></div>`;
    // с кем меняемся: друг (карточка игрока) или участник гильдии (public/guild.js — он кладёт участника в S.player)
    const p = S.player?.id === t.friendId || !o.nick ? (S.player || {}) : { nick: o.nick };
    const inGuild = o.via === 'guild';
    const feeNote = inGuild ? $t('{0} с каждого · участник должен принять', plural(o.fee, 'искра', 'искры', 'искр')) : $t('{0} с каждого · друг должен принять', plural(o.fee, 'искра', 'искры', 'искр'));
    openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button>
      <div class="tr-head"><div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}</div><div><span class="tr-lbl">${$t('Обмен осколками')}</span><h2>${$t('с {0}', esc(p.nick || ''))}</h2></div><button class="tr-q" data-a="profTip" data-tip="${esc(tradeRules())}" aria-label="${$t('Правила обмена')}">?</button></div>
      <div class="tr-rar">${RAR.map((r) => `<button class="${t.rarity === r ? 'on' : ''}" data-a="tradeRarity" data-r="${r}" style="--rc:var(--r-${r})">${label(r)}</button>`).join('')}</div>
      ${o.blocked ? `<div class="tr-blocked">${esc(o.blocked)}</div>` : `
      <div class="tr-deal">${slot(t.give, $t('отдаёшь'))}<i class="tr-swap">${ICON_SWAP}</i>${slot(t.want, $t('получаешь'))}</div>
      <div class="tr-fee">${RWS(o.fee)}<span>${$t('Комиссия')} <b>${o.fee}</b> ${feeNote}${o.feeFull > o.fee ? ` · ${$t('в гильдии дешевле: было {0}', o.feeFull)}` : ''}</span></div>
      <h3 class="tr-h">${$t('Отдаёшь')} <small>${$t('твои свободные осколки')}</small></h3>${grid(o.mine, 'give')}
      <h3 class="tr-h">${$t('Получаешь')} <small>${inGuild ? $t('осколки участника') : $t('осколки друга')}</small></h3>${grid(o.theirs, 'want')}
      <button class="btn primary block tr-go" data-a="tradeSend" ${t.give && t.want ? '' : 'disabled'}>${t.give && t.want ? $t('Предложить обмен') : $t('Выбери обе карты')}</button>`}`);
  }

  // ---------------- перековка ----------------
  // Разбор «Перековки» 17.11.2026 (хозяин игры: «Все пункты» из двенадцати). Шапка ниже (п. 1); сверху — «Можно сейчас»:
  // открыть тянку, которой не хватает меньше всего, и 5 → 1, где осколков больше всего (п. 9); вкладки редкостей — число
  // осколков значком, без обрезки (п. 4); правило — формулой, без абзаца (п. 5). «Лишние» — только сверх нужного на звёзды;
  // в перековке — «осколков»: она берёт любые, сервер в rarities[].spare считает все (п. 3). «Ближе всего» — с золотой
  // каймой и «откроется за N» (п. 6); верс для 5 → 1 — лентой с «новых N» (п. 7). В окнах — ×1 / ×5 / ×10 до лимита дня
  // (п. 8) и «новая» в «Может выпасть» (п. 12). «Преображение» — внизу, пока закрыто — одной строкой, без погашенной
  // кнопки (п. 2, 10). Подписи — не мельче 12 px, касания — не меньше 40 px (п. 11).
  async function loadForge() {
    try { S.forge = await api('forge'); if (S.tab === 'collection' && S.colTab === 'forge') render(); } catch {}
  }
  const bigR = (x) => x === 'legendary' || x === 'mythic';
  const shardIc = (r) => ICON.shardOf(`var(--r-${r})`);
  const forgesWord = (n) => plural(n, 'перековку', 'перековки', 'перековок');
  // лишние осколки редкости — сверх нужного на все звёзды (у тянок на 5 звёздах), как в «Лишних осколках» и эссенции
  const freeOf = (r) => Object.entries(S.me.cards).reduce((n, [id, e]) => n + (S.CARDS[id]?.rarity === r && e.unlocked ? spareOf(e) : 0), 0);
  // п. 9: до двух дел на сейчас. Открыть: закрытая тянка, которой не хватает меньше всего, если на это хватает чужих осколков
  // её редкости и перековок на сегодня. 5 → 1: редкость, где осколков больше всего
  function forgeTips(f) {
    const open = (r) => !(bigR(r) && f.island < f.rules.bigIsland);
    let best = null;
    for (const x of f.rarities) {
      if (!open(x.rarity) || x.left <= 0) continue;
      const need = S.roster.rarity[x.rarity].unlock;
      for (const c of S.roster.cards) {
        if (c.rarity !== x.rarity || c.special) continue;
        const e = S.me.cards[c.id];
        if (e?.unlocked) continue;
        const gap = Math.max(0, need - (e?.shards || 0));
        if (gap < 1 || gap > x.left || x.spare - (e?.shards || 0) < gap * f.rules.convertIn) continue;
        if (!best || gap < best.gap) best = { id: c.id, gap, r: x.rarity };
      }
    }
    const tips = [];
    if (best) tips.push(`<button class="fg-tip" data-a="forgeTip" data-tk="pick" data-id="${best.id}" data-r="${best.r}"><span class="fs-ava">${avatarHtml(best.id)}</span>
      <span class="grow"><b>${esc(S.CARDS[best.id].name)}</b><small>${$t('откроется за {0}', best.gap)} ${forgesWord(best.gap)}</small></span></button>`);
    const up = f.rarities.filter((x) => x.into && open(x.into) && (x.upLeft ?? x.left) > 0 && x.spare >= f.rules.upgradeIn).sort((a, b) => b.spare - a.spare)[0];
    if (up) {
      const n = Math.min(up.upLeft ?? up.left, Math.floor(up.spare / f.rules.upgradeIn));
      tips.push(`<button class="fg-tip" data-a="forgeTip" data-tk="up" data-r="${up.rarity}"><i class="fg-tip-ic" style="--rc:var(--r-${up.into})">${shardIc(up.into)}</i>
        <span class="grow"><b>${label(up.rarity)} → ${label(up.into)}</b><small>${$t('до {0} раз сегодня', n)}</small></span></button>`);
    }
    return tips.length ? `<div class="fg-tips"><div class="fg-tips-h">${$t('Можно сейчас')}</div><div class="fg-tips-row">${tips.join('')}</div></div>` : '';
  }
  // правило формулой: N осколков → 1; справа — цена (лимит дня — одной строкой под вкладками, второй разбор, п. 2)
  const formula = (r, inN, out, fee) => `<div class="fg-formula" style="--rc:var(--r-${r})"><span class="fgf-in">${shardIc(r).repeat(Math.min(inN, 5))}<b>${inN}</b></span>
    <i class="fgf-arr" aria-hidden="true">→</i>${out}<span class="fg-meta">${ICON.sparkN(fee)}${fmt(fee)}</span></div>`;
  // до сброса дневных лимитов — 00:00 МСК
  const resetIn = () => fmtLeft(nextMskMidnight() - now());
  // Второй разбор «Перековки» 17.11.2026 (хозяин игры: «Все пункты» из восьми), п. 2 и 4. Лимит дня — один на редкость:
  // сервер считает 2 → 1 и 5 → 1 вместе, а в панелях стояло по своему «сегодня 10 из 10», и после пяти 2 → 1 у 5 → 1 тоже
  // становилось 5 — читалось как ошибка. Теперь одна строка под вкладками с точками остатка; кончился — «На сегодня всё,
  // новые через N». У Mythic и у Legendary (её 5 → 1 куёт Mythic) — ещё недельный лимит Mythic.
  function dayLine(f, r, info) {
    const per = f.rules.perDay?.[r] ?? info.left, left = info.left;
    const week = f.mythicLeft === undefined ? '' : r === 'mythic' ? $t('с Mythic на неделе ещё {0} из {1}', f.mythicLeft, f.rules.mythicPerWeek)
      : info.into === 'mythic' ? $t('в Mythic на неделе ещё {0} из {1}', f.mythicLeft, f.rules.mythicPerWeek) : '';
    const pips = `<span class="fg-pips" aria-hidden="true">${Array.from({ length: Math.min(per, 10) }, (_, k) => `<i class="${k < left ? 'on' : ''}"></i>`).join('')}</span>`;
    if (left <= 0) {
      const weekOut = r === 'mythic' && f.mythicLeft === 0;
      return `<div class="fg-day out" style="--rc:var(--r-${r})">${pips}<span class="grow"><b>${weekOut ? $t('Лимит недели исчерпан') : $t('На сегодня всё')}</b>
        <small>${weekOut ? week : $t('новые через {0}', resetIn())}</small></span></div>`;
    }
    const both = info.into ? $t('общие для {0} → 1 и {1} → 1', f.rules.convertIn, f.rules.upgradeIn) : '';
    return `<div class="fg-day" style="--rc:var(--r-${r})">${pips}<span class="grow"><b>${$t('Осталось сегодня: {0} из {1}', left, per)}</b>
      <small>${[both, week].filter(Boolean).join(' · ')}</small></span></div>`;
  }
  // п. 6: «Ближе всего» — лентой карт (17.11.2026; сначала были строки с портретом, полоской и золотой плашкой «1 перековка»
  // у каждой — хозяин игры: «тут дизайн не оч, оформи лучше»). Карта «в стекле» сама показывает, сколько осколков собрано
  // (как в коллекции) — нет: «стекло» с нулём осколков выходило сплошь серым. Карта в цвете — что получишь (как «Получаешь»
  // в окне перековки), на верхней кромке — замок (откроется) или звезда (поднимется); под ней — до чего и сколько перековок,
  // до трёх — золотым числом. Лента листается (HS_ROWS в app.js), карт —
  // до восьми. Лимит кончился — лента тише и ведёт в карточку тянки, а не в окно с погашенной кнопкой (п. 4); на звезду
  // уже хватает — тоже в карточку, поднимать.
  function nearStrip(cards, off) {
    const gapOf = (c) => { const e = S.me.cards[c.id]; const need = S.roster.rarity[c.rarity].unlock;
      return !e?.unlocked ? Math.max(0, need - (e?.shards || 0)) : e.starNeed ? 100 + Math.max(0, e.starNeed - e.shards) : 999; };
    // особая карта (Основательница) — первой: её осколки есть только здесь, сюда ведёт строка из её карточки
    const near = cards.slice().sort((a, b) => (b.special ? 1 : 0) - (a.special ? 1 : 0) || gapOf(a) - gapOf(b)).filter((c) => gapOf(c) < 999).slice(0, 8);
    if (!near.length) return '';
    const item = (c) => {
      const e = S.me.cards[c.id] || {}, open = !!e.unlocked;
      const need = open ? e.starNeed : S.roster.rarity[c.rarity].unlock;
      const g = Math.max(0, need - (e.shards || 0));
      return `<div class="fgs${g <= 3 ? ' hot' : ''}${off ? ' off' : ''}" role="button" tabindex="0" data-a="${off || !g ? 'card' : 'forgePick'}" data-id="${c.id}" style="--rc:var(--r-${c.rarity})">
        <span class="fgs-card">${cardHtml(c.id, { preview: true, noVerse: true, mini: true })}<i class="fgs-badge ${open ? 'st' : 'lk'}" aria-hidden="true">${open ? ICON.star : LOCK}</i></span>
        <span class="fgs-cap"><small>${open ? $t('до звезды') : $t('до открытия')}</small><b>${g ? `${g} ${plural(g, 'перековка', 'перековки', 'перековок')}` : `★ ${$t('готово')}`}</b></span></div>`;
    };
    return `<div class="fg-near-h">${$t('Ближе всего')}</div><div class="hs-wrap mid"><div class="fgs-row">${near.map(item).join('')}</div>${hsArrows()}</div>`;
  }
  // п. 5: «Не трогать» — осколки этих тянок перековка не берёт; нажатие снимает отметку
  function keepHtml(f) {
    const ids = (f.keep || []).filter((id) => S.CARDS[id]);
    if (!ids.length) return '';
    return `<div class="panel fg-keep"><h3>${$t('Не трогать')} <small>${$t('их осколки перековка не берёт')}</small></h3>
      <div class="fgk-list">${ids.map((id) => `<button class="fgk" data-a="forgeKeep" data-id="${id}" data-on="0" style="--rc:var(--r-${S.CARDS[id].rarity})" aria-label="${esc($t('Снова брать осколки: {0}', S.CARDS[id].name))}"><span class="fs-ava">${avatarHtml(id)}</span><small>${esc(shortName(S.CARDS[id].name))}</small><i class="fgk-x" aria-hidden="true">${ICON.close}</i></button>`).join('')}</div></div>`;
  }
  function forgePage() {
    if (!S.forge) { if (!S.pv) loadForge(); return skel('cards'); }
    const f = S.forge;
    const r = S.forgeRarity || 'common';
    const info = f.rarities.find((x) => x.rarity === r);
    const lockedConvert = bigR(r) && f.island < f.rules.bigIsland;
    const lockedUp = info.into && bigR(info.into) && f.island < f.rules.bigIsland;
    // особая карта (Основательница) — только у владелицы: других осколков у неё нет (сервер — forgeConvert)
    const cards = S.roster.cards.filter((c) => (!c.special || S.me.cards[c.id]?.unlocked) && c.rarity === r)
      .sort((a, b) => (S.me.cards[b.id]?.unlocked ? 1 : 0) - (S.me.cards[a.id]?.unlocked ? 1 : 0));
    const verse = S.forgeVerse || S.roster.verses[0].id;
    const fee = f.rules.fee[r], free = freeOf(r);
    const upLeft = info.upLeft ?? info.left;
    const off = info.left <= 0;
    const lock = (txt) => `<div class="fg-lock">${txt}</div>`;
    const near = lockedConvert ? '' : nearStrip(cards, off);
    const cell = (c) => `<div class="fg-c" data-a="${off ? 'card' : 'forgePick'}" data-id="${c.id}">${cardHtml(c.id)}</div>`;
    return `
      <div class="forge-hero"><h2>${$t('Кузня осколков')}</h2><p>${$t('Перекуй осколки в ту тянку, которую ждёшь')}</p></div>
      ${forgeTips(f)}
      <div class="tabs fg-rar">${f.rarities.map((x) => `<button class="${x.rarity === r ? 'on' : ''}" data-a="forgeRarity" data-r="${x.rarity}" style="--rc:var(--r-${x.rarity})" aria-label="${label(x.rarity)}: ${$t('осколков {0}', fmt(x.spare))}">
        <span>${label(x.rarity)}</span><small>${shardIc(x.rarity)}${fmt(x.spare)}</small></button>`).join('')}</div>
      ${lockedConvert ? '' : dayLine(f, r, info)}
      <div class="panel fg-conv">
        <h3>${$t('{0} → 1 нужной тянки', f.rules.convertIn)}</h3>
        ${formula(r, f.rules.convertIn, `<span class="fgf-out">${shardIc(r)}<b>1</b><small>${$t('нужной')}</small></span>`, fee)}
        <div class="fg-have">${$t('Осколков {0}: {1}', label(r), fmt(info.spare))}${free ? ` · ${$t('лишних {0}', fmt(free))}` : ''}</div>
        ${lockedConvert ? lock($t('Перековка Legendary и Mythic откроется на 3-м острове.'))
          : `${near}<details class="fg-all"${near ? '' : ' open'}><summary>${$t('Все тянки {0} · {1}', label(r), cards.length)}</summary><div class="grid">${cards.map(cell).join('')}</div></details>`}
      </div>
      ${info.into ? `<div class="panel fg-up">
        <h3>${f.rules.upgradeIn} → 1 ${label(info.into)}</h3>
        ${formula(r, f.rules.upgradeIn, `<span class="fgf-out" style="--rc:var(--r-${info.into})">${shardIc(info.into)}<b>1</b><small>${$t('случайный {0}', label(info.into))}</small></span>`, fee)}
        <div class="fg-sub">${$t('Из какого верса')}</div>
        <div class="hs-wrap mid"><div class="fu-row">${S.roster.verses.filter((v) => v.id !== 'special').map((v) => {
          const pool = S.roster.cards.filter((c) => c.verse === v.id && c.rarity === info.into && !c.special);
          const nw = pool.filter((c) => !S.me.cards[c.id]?.unlocked).length;
          // п. 7: кто в пуле — лицами, как в игре везде: открытые цветные, ещё не открытые серые с зелёной каймой «новая»
          const faces = pool.map((c) => `<i class="fu-f${S.me.cards[c.id]?.unlocked ? ' have' : ''}">${avatarHtml(c.id)}</i>`).join('');
          return `<button class="fu-v ${v.id === verse ? 'on' : ''}" data-a="forgeVerse" data-v="${v.id}" style="--vc:${v.color}" aria-pressed="${v.id === verse}"><img src="/banners/sm/${esc(v.id)}.webp?v=2" alt="" width="576" height="324" loading="lazy" decoding="async">
            <span class="fu-faces" aria-hidden="true">${faces}</span><b>${esc(v.short || v.name)}</b><small class="${nw ? 'nw' : ''}">${nw ? `${$t('новых {0} из {1}', nw, pool.length)}` : `${$t('все {0} есть', pool.length)}`}</small></button>`;
        }).join('')}</div>${hsArrows()}</div>
        ${lockedUp ? lock($t('Перековка в Legendary и Mythic откроется на 3-м острове.'))
          // нельзя — почему, тихой строкой, а не погашенной кнопкой
          : upLeft <= 0 ? `<div class="fg-quiet">${info.into === 'mythic' && f.mythicLeft === 0 ? $t('Лимит недели исчерпан') : $t('На сегодня всё — новые через {0}', resetIn())}</div>`
          : info.spare < f.rules.upgradeIn ? `<div class="fg-quiet">${$t('Нужно {0} осколков {1}, есть {2}', f.rules.upgradeIn, label(r), fmt(info.spare))}</div>`
          : `<button class="btn primary block fg-upgo" data-a="forgeUpAsk">${$t('Перековать в {0}', label(info.into))}</button>`}
      </div>` : ''}
      ${keepHtml(f)}
      ${spareHtml('forge')}
      ${transformPanel()}`;
  }
  // Лишние осколки: у тянок на 5 звёздах — сверх нужного на их красно-чёрные звёзды (сервер считает spare);
  // старый сервер spare не знает — тогда как раньше: все осколки тянок, которым звёзды больше не нужны.
  const spareOf = (e) => (e.spare !== undefined ? e.spare : !e.starNeed ? e.shards : 0);
  // Панель «Лишние осколки» — разбор 19.11.2026 (хозяин игры: «Все пункты» из девяти). Продажа — выбором и через окно
  // «Продать?» (раньше одно нажатие продавало всё); Legendary и Mythic по умолчанию не выбраны — из их лишних в Перековке
  // выходят новые тянки; тянки с отметкой «Не трогать» из Перековки здесь не продаются (замочек); под каждой тянкой — сколько
  // искр она даст; редкости — фишками с суммой (нажатие — выбрать или снять всю редкость); тянки — лентой с прокруткой
  // (fs-row в HS_ROWS); цены и «почему лишние» — окном по «?»; продажа — одним запросом card/sell-spare (всё или ничего).
  // Выбор — S.spareSel { id: true | false } до продажи; не выбирал — действует правило по редкости.
  const SPARE_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const SPARE_TOP = ['legendary', 'mythic'];
  const spareKept = () => new Set([...(S.me.forgeKeep || []), ...(S.forge?.keep || [])]);
  const spareList = () => {
    const kept = spareKept();
    return Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && spareOf(e) > 0 && S.CARDS[id])
      .map(([id, e]) => { const r = S.CARDS[id].rarity; return { id, r, n: spareOf(e), price: S.roster.rarity[r].sell, kept: kept.has(id) }; })
      .sort((a, b) => SPARE_ORDER.indexOf(a.r) - SPARE_ORDER.indexOf(b.r) || b.n - a.n);
  };
  const spareOn = (x) => !x.kept && (S.spareSel?.[x.id] ?? !SPARE_TOP.includes(x.r));
  const spareSum = (xs) => xs.reduce((a, x) => a + x.n * x.price, 0);
  const SPARE_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // Раздел «Преображение» в Перековке: сколько эссенции и где взять, распыление лишних Common / Rare / Epic
  // (Legendary и Mythic — по одной, в окне продажи её осколков), карты «Готовы» и «Скоро».
  function distillPlan() {
    const rates = S.roster.distill?.rate, left = S.me.distill?.left ?? 0;
    if (!rates || left <= 0) return null;
    const order = ['common', 'rare', 'epic'];
    const list = Object.entries(S.me.cards).filter(([id, e]) => S.CARDS[id] && order.includes(S.CARDS[id].rarity) && (e.spare || 0) > 0)
      .sort(([a, x], [b, y]) => order.indexOf(S.CARDS[a].rarity) - order.indexOf(S.CARDS[b].rarity) || y.spare - x.spare);
    let got = 0;
    const by = {};
    for (const [id, e] of list) {
      const [inN, outN] = rates[S.CARDS[id].rarity];
      let want = e.spare;
      while (want >= inN && got < left) { want -= inN; got += outN; by[S.CARDS[id].rarity] = (by[S.CARDS[id].rarity] || 0) + inN; }
      if (got >= left) break;
    }
    return got ? { got, by } : null;
  }
  // п. 2, 10: «Преображение» — внизу; пока закрыто (ни готовых, ни скорых, ни эссенции, ни распыления) — одной строкой;
  // распылять нечего — тихая строка вместо погашенной кнопки
  function transformPanel() {
    if (S.me.essence === undefined) return ''; // старый сервер
    const ess = S.me.essence || 0, left = S.me.distill?.left ?? 0;
    const plan = distillPlan();
    const mine = Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && S.CARDS[id] && (e.transform || e.red));
    const ready = mine.filter(([, e]) => tfReady(e)).map(([id]) => id);
    const soon = mine.filter(([, e]) => e.transform && !tfReady(e) && e.level >= 40).sort(([, a], [, b]) => b.level - a.level).map(([id]) => id);
    if (!ready.length && !soon.length && !ess && !plan) {
      return `<div class="panel tfp tfp-min"><i class="tfp-ess">${ICON.essence}</i><div class="grow"><b>${$t('Преображение')}</b><small>${$t('откроется на 50-м уровне у тянки с 5 звёздами · эссенции 0')}</small></div></div>`;
    }
    const mini = (id, note) => `<div class="tfp-c" data-a="card" data-id="${id}"><span class="tfp-ava">${avatarHtml(id)}</span><small>${note}</small></div>`;
    const note = (id) => { const e = S.me.cards[id]; return e.transform ? `${$t('{0} ур.', e.level)}` : `${$t('звезда {0}', (e.red || 0) + 1)}`; };
    return `<div class="panel tfp">
      <h3>${$t('Преображение')}</h3>
      <div class="tfp-top"><i class="tfp-ess">${ICON.essence}</i><div class="grow"><b>${fmt(ess)}</b><small>${S.me.abyss?.on ? $t('эссенции · где взять: Бездна, лишние осколки, пропуск сезона, магазин') : $t('эссенции · где взять: Испытания, лишние осколки, пропуск сезона, магазин')}</small></div></div>
      <div class="tfp-dist"><div class="grow"><b>${$t('Лишние осколки → эссенция')}</b><small>${$t('сверх нужного на звёзды Преображения · на этой неделе ещё {0}', left)}</small></div>
        ${plan ? `<button class="btn" data-a="distillAll">${Object.entries(plan.by).map(([r, n]) => `${label(r)} ×${n}`).join(', ')} → ${ICON.essence}${plan.got}</button>`
          : `<small class="tfp-quiet">${left ? $t('Пока нечего: лишние появятся у тянок на 5 звёздах') : $t('Лимит недели исчерпан')}</small>`}</div>
      ${ready.length ? `<div class="tfp-h">${$t('Готовы')}</div><div class="tfp-list">${ready.map((id) => mini(id, note(id))).join('')}</div>` : ''}
      ${soon.length ? `<div class="tfp-h">${$t('Скоро')} <small>${$t('5 звёзд, уровень 40+')}</small></div><div class="tfp-list">${soon.slice(0, 8).map((id) => mini(id, note(id))).join('')}</div>` : ''}
      ${!ready.length && !soon.length ? $t('<div class="small muted">Преображение открывается на 50-м уровне у тянки с 5 звёздами.</div>') : ''}
    </div>`;
  }
  // редкости с лишними: сколько осколков и искр, выбраны ли все (all) или часть (some); тянки «Не трогать» не в счёт
  function spareGroups(list) {
    return SPARE_ORDER.map((r) => {
      const xs = list.filter((x) => x.r === r && !x.kept);
      if (!xs.length) return null;
      const on = xs.filter(spareOn);
      return { r, xs, n: xs.reduce((a, x) => a + x.n, 0), v: spareSum(xs), all: on.length === xs.length, some: on.length > 0 };
    }).filter(Boolean);
  }
  function spareTile(x) {
    const on = spareOn(x);
    return `<button class="fs-c${x.kept ? ' kept' : on ? ' on' : ''}" data-a="spareToggle" data-id="${x.id}" style="--rc:var(--r-${x.r})" aria-pressed="${on}" aria-label="${esc(S.CARDS[x.id].name)}">`
      + `<span class="fs-ava">${avatarHtml(x.id)}</span><i class="fs-mark" aria-hidden="true">${x.kept ? LOCK : SPARE_CHECK}</i>`
      + `<small class="fs-n">${shardIc(x.r)}${x.n}</small><small class="fs-v">${RWS(x.n * x.price)}${fmt(x.n * x.price)}</small></button>`;
  }
  // низ панели: «Продать …» или тихая строка, когда ничего не выбрано (погашенной кнопки нет)
  function spareFoot(list) {
    const sel = list.filter(spareOn), sum = spareSum(sel);
    if (!sel.length) return `<div class="fsp-none">${$t('Ничего не выбрано — нажми на тянку')}</div>`;
    const all = sel.length === list.filter((x) => !x.kept).length;
    return `<button class="btn primary block" data-a="spareSell">${all ? $t('Продать все · {0}{1}', RWS(sum), fmt(sum)) : $t('Продать выбранные · {0}{1}', RWS(sum), fmt(sum))}</button>`;
  }
  const spareTopOff = (list) => list.some((x) => !x.kept && SPARE_TOP.includes(x.r) && !spareOn(x));
  // where: 'shop' — в Магазине (есть строка со ссылкой в Перековку), 'forge' — в самой Перековке
  function spareHtml(where = 'forge') {
    const list = spareList();
    if (!list.length) return '';
    return `<div class="panel fg-spare" id="fg-spare">
      <h3>${$t('Лишние осколки')} <small>${$t('сверх нужного на звёзды')}</small><button class="fsp-q" data-a="spareHow" aria-label="${esc($t('Как это работает'))}">?</button></h3>
      <div class="fsp-gs">${spareGroups(list).map((g) => `<button class="fsp-g${g.all ? ' on' : g.some ? ' part' : ''}" data-a="spareGroup" data-r="${g.r}" style="--rc:var(--r-${g.r})" aria-pressed="${g.all}"><b>${label(g.r)}</b><span>${shardIc(g.r)}${g.n}<i>·</i>${RWS(g.v)}${fmt(g.v)}</span></button>`).join('')}</div>
      <div class="hs-wrap mid"><div class="fs-row">${list.map(spareTile).join('')}</div>${hsArrows()}</div>
      ${where === 'shop' && list.some((x) => !x.kept && SPARE_TOP.includes(x.r)) ? `<button class="fsp-alt" data-a="tab" data-t="collection" data-col="forge"${spareTopOff(list) ? '' : ' hidden'}><span>${$t('Legendary и Mythic не выбраны: в Перековке из лишних выходит новая тянка')}</span><b aria-hidden="true">›</b></button>` : ''}
      <div class="fsp-foot">${spareFoot(list)}</div></div>`;
  }
  // выбор поменялся — плитки, фишки и низ правятся на месте: лента не прыгает, прокрутка та же
  function spareSync() {
    const box = document.getElementById('fg-spare');
    if (!box) return;
    const list = spareList(), by = Object.fromEntries(list.map((x) => [x.id, x]));
    box.querySelectorAll('.fs-c').forEach((el) => {
      const x = by[el.dataset.id];
      if (!x) return;
      const on = spareOn(x);
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', String(on));
    });
    for (const g of spareGroups(list)) {
      const el = box.querySelector(`.fsp-g[data-r="${g.r}"]`);
      if (!el) continue;
      el.classList.toggle('on', g.all);
      el.classList.toggle('part', !g.all && g.some);
      el.setAttribute('aria-pressed', String(g.all));
    }
    const alt = box.querySelector('.fsp-alt');
    if (alt) alt.hidden = !spareTopOff(list);
    box.querySelector('.fsp-foot').innerHTML = spareFoot(list);
  }
  // окно «Продать?»: по редкостям — сколько тянок, осколков и искр; продажа — только отсюда
  function spareAskHtml(sel) {
    const rows = SPARE_ORDER.map((r) => {
      const xs = sel.filter((x) => x.r === r);
      if (!xs.length) return '';
      return `<div class="fsp-ar" style="--rc:var(--r-${r})"><b>${label(r)}</b><span>${xs.length} ${plural(xs.length, 'тянка', 'тянки', 'тянок')} · ${shardIc(r)}${xs.reduce((a, x) => a + x.n, 0)}</span><em>${RWS(spareSum(xs))}${fmt(spareSum(xs))}</em></div>`;
    }).join('');
    const sum = spareSum(sel);
    return `<button class="x" data-a="closeSheet" aria-label="${esc($t('Закрыть'))}">${ICON.close}</button><h2>${$t('Продать лишние осколки?')}</h2>
      <div class="fsp-ask">${rows}</div>
      <div class="fsp-total"><span>${$t('Получишь')}</span><b>${RWS(sum)}${fmt(sum)}</b></div>
      <div class="fsp-warn">${$t('Осколки уйдут насовсем — вернуть их нельзя.')}</div>
      <div class="btns"><button class="btn" data-a="closeSheet">${$t('Отмена')}</button><button class="btn primary fsp-go" data-a="spareSellGo">${$t('Продать за {0}{1}', RWS(sum), fmt(sum))}</button></div>`;
  }
  // «?»: что это, цены, что выгоднее, «Не трогать» — пунктами, а не абзацем на панели
  function spareHowHtml() {
    const R = S.roster.rarity;
    const row = (k, v) => `<div class="fsp-kv"><b>${k}</b><span>${v}</span></div>`;
    return `<button class="x" data-a="closeSheet" aria-label="${esc($t('Закрыть'))}">${ICON.close}</button><h2>${$t('Лишние осколки')}</h2>
      <div class="fsp-how">
        ${row($t('Что это'), $t('Осколки тянки на 5 звёздах сверх нужного на её звёзды Преображения.'))}
        ${row($t('Цена'), `<span class="fsp-prices">${SPARE_ORDER.map((r) => `<i style="--rc:var(--r-${r})">${label(r)} ${RWS(R[r].sell)}${R[r].sell}</i>`).join('')}</span><small>${$t('за осколок')}</small>`)}
        ${row($t('Выгоднее'), $t('В Перековке из лишних выходят осколки новых тянок, а в Преображении — эссенция. Поэтому Legendary и Mythic сразу не выбраны.'))}
        ${row($t('Не трогать'), $t('Тянки с этой отметкой в Перековке здесь не продаются.'))}
      </div>`;
  }
  // Что станет с тянкой, у которой перековка берёт осколки: «лишние» (тянке на 5 звёздах они уже не нужны),
  // «на звезду хватит» (после перековки осколков всё ещё хватает на следующую звезду) или сколько останется
  // до открытия / до звезды. ok — потери прогресса нет (подпись зелёная), spare — осколки именно лишние.
  function srcNote(id, n) {
    const e = S.me.cards[id] || {};
    const rest = Math.max(0, (e.shards || 0) - n);
    if (e.unlocked && (!e.starNeed || n <= spareOf(e))) return { ok: true, spare: true, text: $t('лишние') };
    if (!e.unlocked) return { text: `${$t('до открытия {0}/{1}', rest, S.roster.rarity[S.CARDS[id].rarity].unlock)}` };
    return rest >= e.starNeed ? { ok: true, text: $t('на звезду хватит') } : { text: `${$t('до звезды {0}/{1}', rest, e.starNeed)}` };
  }
  const forgeNote = (notes) => (notes.every((x) => x.spare) ? $t('Карты остаются у тебя — уходят только лишние осколки.')
    : $t('Карты остаются у тебя — уходят только осколки. Сначала лишние (у тянок на 5 звёздах), потом у кого их больше.'));
  // Низ окон перековки: цена (за все n) и сколько искр останется, сколько перековок этой редкости останется сегодня.
  function forgePay(fee, rarity, left, n = 1) {
    const per = S.forge?.rules?.perDay?.[rarity];
    const cost = fee * n, short = S.me.iskry < cost, out = left !== undefined && left < n;
    return { blocked: short || out, html: `<div class="fg2-pay">
      <div class="fg2-tile${short ? ' bad' : ''}"><small>${n > 1 ? $t('Цена ×{0}', n) : $t('Цена')}</small><b>${RWS(cost)}${fmt(cost)}</b><em>${short ? `${$t('не хватает {0}', fmt(cost - S.me.iskry))}` : `${$t('останется {0}', fmt(S.me.iskry - cost))}`}</em></div>
      ${left !== undefined ? `<div class="fg2-tile${out ? ' bad' : ''}"><small>${$t('Осталось сегодня')}</small><b>${left}${per ? ` ${$t('из {0}', per)}` : ''}</b><em>${out ? $t('приходи завтра') : `${$t('для {0}', label(rarity))}`}</em></div>` : ''}</div>` };
  }
  const forgeX = `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>`;
  // п. 8: сколько перековок за раз — ×1, ×5, ×10 и «все N» до лимита дня, осколков и искр; выбор живёт до закрытия окна
  function forgeTimes(max) {
    const opts = [1, 5, 10].filter((n) => n <= max);
    if (max > 1 && !opts.includes(max)) opts.push(max);
    if (!opts.includes(S.forgeN)) S.forgeN = 1;
    return opts.length > 1 ? `<div class="fg-n" role="radiogroup" aria-label="${$t('Сколько раз')}"><span>${$t('Сколько раз')}</span>${opts.map((n) => `<button class="${n === S.forgeN ? 'on' : ''}" data-a="forgeN" data-fn="${n}" role="radio" aria-checked="${n === S.forgeN}">×${n}</button>`).join('')}</div>` : '';
  }
  const fgSheet = () => $('#overlay .sheet')?.classList.add('fg-sh'); // крестик — 40 px (п. 11)
  // Окно перековки 5 → 1: шапка с баннером верса и правилом; «Отдаёшь» — осколки и у кого они берутся,
  // «Получаешь» — случайный осколок редкостью выше; кого может дать (новые — с пометкой); сколько раз; цена и лимит.
  // again — план заново в открытом окне (после «не трогать»): выбранное «сколько раз» остаётся; не хватает осколков — окно закрывается
  async function forgeUpAsk(again = false) {
    const f = S.forge;
    const from = S.forgeRarity || 'common';
    const vid = S.forgeVerse || S.roster.verses[0].id;
    const d = await api('forge/upgrade', { rarity: from, verse: vid, dry: true });
    if (!d.plan) { if (again) { closeSheet(); render(); } return toast(`${$t('Нужно {0} {1} {2}', d.need, plural(d.need, 'осколок', 'осколка', 'осколков'), label(from))}`, true); }
    if (!again) S.forgeN = 1;
    S.fgAsk = { kind: 'up', from, vid, d, f };
    drawForgeUp();
  }
  function drawForgeUp() {
    const { from, vid, d, f } = S.fgAsk;
    const info = f.rarities.find((x) => x.rarity === from);
    const v = S.VERSES[vid];
    const pool = S.roster.cards.filter((c) => c.verse === vid && c.rarity === info.into && !c.special);
    const n = d.need, left = info.upLeft ?? info.left;
    const max = Math.max(1, Math.min(left, Math.floor(info.spare / n), Math.floor(S.me.iskry / d.fee)));
    const times = forgeTimes(max), k = S.forgeN || 1;
    const pay = forgePay(d.fee, from, left, k);
    // п. 8 второго разбора: ещё не открытые выпадают чаще (вес rules.newWeight на сервере) — шанс каждой в процентах
    const w = f.rules.newWeight || 1, wOf = (c) => (S.me.cards[c.id]?.unlocked ? 1 : w);
    const total = pool.reduce((a, c) => a + wOf(c), 0) || 1;
    const mixed = w > 1 && pool.some((c) => S.me.cards[c.id]?.unlocked) && pool.some((c) => !S.me.cards[c.id]?.unlocked);
    openSheet(`<div class="fg2-hero" style="background-image:linear-gradient(90deg, #160b2af0 24%, #160b2a99 50%, #160b2a33), url('/banners/${esc(vid)}.webp?v=2')">${forgeX}
        <h2>${$t('Перековка')}</h2><p>${$t('{0} любых {1} {2}', n, plural(n, 'осколок', 'осколка', 'осколков'), label(from))}<br>${$t('→ случайный осколок')} <b>${label(info.into)}</b> ${$t('из «{0}»', esc(v.name))}</p></div>
      <div class="fg2-flow up">
        <div class="fg2-side" style="--rc:var(--r-${from})"><div class="fg2-h">${$t('Отдаёшь')}</div>
          <span class="fu-shards">${shardIc(from).repeat(Math.min(n, 5))}<b>−${n * k}</b></span>
          <div class="fu-src">${d.plan.map((x) => `<button class="fu-s" data-a="forgeKeep" data-id="${x.id}" data-on="1" data-re="up" aria-label="${esc($t('Не трогать: {0}', S.CARDS[x.id].name))}"><span class="fs-ava">${avatarHtml(x.id)}</span><b>−${x.n}</b><i class="fu-lock" aria-hidden="true">${LOCK}</i></button>`).join('')}</div>
          <small class="fu-hint">${$t('Нажми на тянку — её осколки не тронем')}</small></div>
        <span class="fg2-arrow" aria-hidden="true"><i></i><i></i><i></i></span>
        <div class="fg2-side get" style="--rc:var(--r-${info.into})"><div class="fg2-h">${$t('Получаешь')}</div>
          <span class="fu-shards out">${shardIc(info.into)}<b>+${k}</b></span><small class="fg2-what any">${k > 1 ? $t('случайных {0}', label(info.into)) : $t('случайный {0}', label(info.into))}</small></div>
      </div>
      <div class="fg2-note">${forgeNote(d.plan.map((x) => srcNote(x.id, x.n)))}</div>
      <div class="fg2-h pool"><span>${$t('Может выпасть · {0}', pool.length)}</span>${mixed ? `<small>${$t('новые — в {0} раза чаще', w)}</small>` : ''}</div>
      <div class="fu-pool">${pool.map((c) => { const have = !!S.me.cards[c.id]?.unlocked, pct = Math.round((wOf(c) / total) * 100); return `<span class="fu-p ${have ? 'have' : ''}" style="--rc:var(--r-${c.rarity})"><span class="fs-ava">${avatarHtml(c.id)}</span><b class="fu-pb">${pct}%</b><small>${esc(shortName(c.name))}</small>${have ? '' : `<em class="fu-new">${$t('новая')}</em>`}</span>`; }).join('')}</div>
      ${times}${pay.html}
      <button class="btn primary block fg2-go" data-a="forgeUp" data-fn="${k}" ${pay.blocked ? 'disabled' : ''}>${k > 1 ? $t('Перековать ×{0} · {1}{2}', k, RWS(d.fee * k), fmt(d.fee * k)) : $t('Перековать · {0}{1}', RWS(d.fee), d.fee)}</button>`);
    fgSheet();
  }
  // Окно перековки 2 → 1: шапка-картинка с правилом; «Отдаёшь» — чьи осколки уходят и что у этих тянок останется,
  // «Получаешь» — +N осколков выбранной тянки; прогресс цели «было → станет»; что карты остаются у игрока;
  // сколько раз; цена с остатком искр и сколько перековок этой редкости осталось сегодня.
  async function forgeAsk(id, again = false) {
    const d = await api('forge/convert', { id, dry: true });
    const c = S.CARDS[id];
    if (!d.plan) { if (again) { closeSheet(); render(); } return toast(`${$t('Нужно {0} {1} других тянок {2}', d.need, plural(d.need, 'осколок', 'осколка', 'осколков'), label(c.rarity))}`, true); }
    if (!again) S.forgeN = 1;
    S.fgAsk = { kind: 'convert', id, d };
    drawForgeAsk();
  }
  function drawForgeAsk() {
    const { id, d } = S.fgAsk;
    const c = S.CARDS[id];
    const e = S.me.cards[id];
    const open = !!e?.unlocked;
    const need = open ? e.starNeed || 0 : S.roster.rarity[c.rarity].unlock;
    const ri = S.forge?.rarities?.find((x) => x.rarity === c.rarity);
    const left = ri?.left;
    const avail = Math.max(0, (ri?.spare ?? 0) - (e?.shards || 0)); // чужие осколки этой редкости
    const max = Math.max(1, Math.min(left ?? 1, Math.floor(avail / d.need), Math.floor(S.me.iskry / d.fee)));
    const times = forgeTimes(max), k = S.forgeN || 1;
    const now0 = Math.min(need || 0, open ? e.shards || 0 : e?.shards || 0);
    const after = Math.min(need || 0, now0 + k);
    const goal = !need ? $t('все звёзды собраны') : open ? (e.red ? `${$t('до звезды Преображения {0}', e.red + 1)}` : `${$t('до звезды {0}', e.stars + 1)}`) : $t('до открытия');
    const done = need && after >= need;
    const sh = shardIc(c.rarity);
    const notes = d.plan.map((x) => srcNote(x.id, x.n));
    const pay = forgePay(d.fee, c.rarity, left, k);
    openSheet(`<div class="fg2-hero">${forgeX}
        <h2>${$t('Перековка')}</h2><p>${$t('{0} любых {1} {2}', d.need, plural(d.need, 'осколок', 'осколка', 'осколков'), label(c.rarity))}<br>${$t('→ осколок нужной тянки')}</p></div>
      <div class="fg2-flow" style="--rc:var(--r-${c.rarity})">
        <div class="fg2-side"><div class="fg2-h">${$t('Отдаёшь')}${k > 1 ? ` <small>${$t('за раз')}</small>` : ''}</div>
          <div class="fg2-in${d.plan.length > 1 ? ' two' : ''}">${d.plan.map((x, j) => `<div class="fg2-src"><div class="fg2-card">${cardHtml(x.id, { preview: true, noVerse: true })}</div>
            <span class="fg2-chip">${sh}−${x.n}</span><small class="fg2-what${notes[j].ok ? ' ok' : ''}">${notes[j].text}</small>
            <button class="fg2-keep" data-a="forgeKeep" data-id="${x.id}" data-on="1" data-re="convert">${LOCK}${$t('Не трогать её')}</button></div>`).join('')}</div></div>
        <span class="fg2-arrow" aria-hidden="true"><i></i><i></i><i></i></span>
        <div class="fg2-side get"><div class="fg2-h">${$t('Получаешь')}</div>
          <div class="fg2-out"><i class="fg2-glow" aria-hidden="true"></i><div class="fg2-card big">${cardHtml(id, { preview: true, noVerse: true })}</div><span class="fg2-chip plus">${sh}+${k}</span></div></div>
      </div>
      <div class="fg2-note">${forgeNote(notes)}${k > 1 ? ` ${$t('Каждый раз осколки берутся заново по тем же правилам.')}` : ''}</div>
      ${need ? `<div class="fg2-prog ${done ? 'done' : ''}" style="--rc:var(--r-${c.rarity});--pa:${(now0 / need).toFixed(3)};--pb:${(after / need).toFixed(3)}">
        <div class="row between"><span>${esc(c.name)} · ${goal}</span><b>${now0} → ${after} / ${need}</b></div>
        <i class="fg2-bar"><i class="was"></i><i class="add"></i></i>
        ${done ? `<em>${open ? $t('Хватит на новую звезду!') : $t('Карта откроется!')}</em>` : ''}
      </div>` : ''}
      ${times}${pay.html}
      <button class="btn primary block fg2-go" data-a="forgeDo" data-id="${id}" data-fn="${k}" ${pay.blocked ? 'disabled' : ''}>${k > 1 ? $t('Перековать ×{0} · {1}{2}', k, RWS(d.fee * k), fmt(d.fee * k)) : $t('Перековать · {0}{1}', RWS(d.fee), d.fee)}</button>`);
    fgSheet();
  }

  // ---------------- сезон ----------------
  // Награда пропуска плиткой: значок + число + подпись.
  const LOCK = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 10V8a5 5 0 0110 0v2h1a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2v-8a2 2 0 012-2zm2 0h6V8a3 3 0 00-6 0z"/></svg>';
  const CHECK = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const CROWN = '<svg viewBox="0 0 24 16"><path fill="currentColor" d="M2 14L0 3l6 4 6-7 6 7 6-4-2 11z"/></svg>';
  // 16.11.2026: билеты, сундуки уровней, сердце Mythic и медали — из набора visuals/icons (как RW в app.js); искры и рамка — прежние
  const RW_NEW = { iskra: 'iskra', iskry: 'iskry', 'ticket-std': 'ticket-std', 'ticket-verse': 'ticket-verse', 'chest-1': 'chest', 'chest-2': 'chest-epic', 'chest-3': 'chest-legendary', mythic: 'mythic-heart', medal: 'medal', 'medal-1': 'place-1', 'medal-2': 'place-2', 'medal-3': 'place-3' };
  const RW = (n) => (RW_NEW[n] ? `<img class="rw-img ic-img" src="/visuals/icons/${RW_NEW[n]}.webp?v=2" alt="" width="160" height="160" decoding="async">`
    : `<img class="rw-img" src="/visuals/rewards/${n}.webp" alt="" width="128" height="128" decoding="async">`);
  const RWS = (n) => RW(fx.sparkKey(n)); // искры по сумме: меньше 200 — одна, от 200 — три (fx.SPARK_BIG)
  // значки из общего набора visuals/icons (как IC в app.js, 16.11.2026)
  const IC = (n) => `<img class="rw-img ic-img" src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" decoding="async">`;
  function rewardTile(r) {
    if (!r) return '';
    // «+25» — с подписью (разбор экрана: «обязательно подписал маленькие +20 и +25 возле наград — сейчас непонятно, что именно они обозначают»)
    const ess = r.essence ? `<em class="ss-ess" title="${$t('{0} эссенции Преображения', r.essence)}">${ICON.essence}${$t('+{0} эссенции', r.essence)}</em>` : '';
    const sm = ess ? '<small class="ss-sm-e">' : '<small>'; // подпись не заходит под значок эссенции
    if (r.pick) {
      const c = fx.RARITY_COLOR[r.pick.rarity];
      return `<i class="ss-ic gem" style="--rc:${c}">${r.pick.full ? ICON.cardOf(c) : ICON.shardOf(c)}</i><b>${r.pick.full ? label(r.pick.rarity) : `×${r.pick.count || 1}`}</b>${sm}${r.pick.full ? $t('на выбор') : `${$t('оск. {0}', label(r.pick.rarity))}`}${r.frame ? $t(' + рамка') : ''}</small>${ess}`;
    }
    if (r.ticketsVerse) return `<i class="ss-ic">${RW('ticket-verse')}</i><b>×${r.ticketsVerse}</b>${$t('{0}баннер', sm)}</small>${ess}`;
    if (r.ticketsStd) return `<i class="ss-ic">${RW('ticket-std')}</i><b>×${r.ticketsStd}</b>${$t('{0}крутки', sm)}</small>${ess}`;
    if (r.essence && !r.iskry) return `<i class="ss-ic ss-ic-ess">${ICON.essence}</i><b>${r.essence}</b><small>${$t('эссенции')}</small>`;
    return `<i class="ss-ic">${RWS(r.iskry || 0)}</i><b>${fmt(r.iskry || 0)}</b>${sm}${plural(r.iskry || 0, 'искра', 'искры', 'искр')}</small>${ess}`;
  }
  const big = (r) => !!(r && (r.pick || r.frame));
  const PERK_FRAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.5" width="14" height="19" rx="3" fill="#2a1408" stroke="#ffd27a" stroke-width="2.2"/><rect x="8.5" y="6" width="7" height="12" rx="1.5" fill="#ff9cc9"/></svg>';

  // Награда маленькой плашкой: картинка + число. Для строки «дальше» на арене.
  function rewardChip(r, cls = '') {
    if (!r) return '';
    let ic, n;
    if (r.pick) { const c = fx.RARITY_COLOR[r.pick.rarity]; ic = r.pick.full ? ICON.cardOf(c) : ICON.shardOf(c); n = r.pick.full ? label(r.pick.rarity) : `×${r.pick.count || 1}`; }
    else if (r.ticketsVerse) { ic = RW('ticket-verse'); n = `×${r.ticketsVerse}`; }
    else if (r.ticketsStd) { ic = RW('ticket-std'); n = `×${r.ticketsStd}`; }
    else if (r.frame && !r.iskry) { ic = RW('frame'); n = $t('рамка'); }
    else if (r.essence && !r.iskry) { ic = ICON.essence; n = r.essence; }
    else { ic = RWS(r.iskry || 0); n = fmt(r.iskry || 0); }
    return `<span class="ss-chip ${cls}" title="${rewardText(r)}"><i>${ic}</i><b>${n}</b>${cls.includes('locked') ? `<em>${LOCK}</em>` : ''}</span>`;
  }

  function seasonPanel() {
    const s = S.me.season;
    if (!s) return '';
    const maxed = s.tier >= s.tiers;
    const inTier = maxed ? s.perTier : s.points - s.tier * s.perTier;
    const p = inTier / s.perTier;
    const nx = s.next;
    // следующая награда — картинками: бесплатная и премиум (без премиума — приглушена, с замком)
    // «Забрать награды» — одной строкой: число наград — меткой на сундучке (с «· N» в тексте кнопка в половину ширины переносилась)
    const nextLine = s.claimable ? `<span class="ss-mini-claim"><i class="ss-claim-chest">${IC('gift')}<em>${s.claimable}</em></i>${$t('Забрать награды')}</span>`
      : maxed ? $t('<span class="small muted">Пропуск пройден целиком</span>')
      : nx ? `<span class="ss-next"><span class="ss-next-l">${$t('Ур. {0}', s.tier + 1)}</span>${rewardChip(nx.free)}${nx.prem ? rewardChip(nx.prem, s.premium ? 'prem' : 'prem locked') : ''}</span>` : '';
    // 16.11.2026, хозяин игры: «"Сезон 1" рядом выглядит скучнее. Добавил бы сезонную эмблему и сделал шкалу прогресса крупнее».
    // Эмблема сезона (visuals/season/emblem.webp, Nano Banana Pro) с уровнем пропуска на золотой метке, «Сезон N» и сколько
    // осталось; под ними толстая шкала очков уровня с числом внутри, дальше — «Забрать награды» или следующие награды.
    // На метке эмблемы — «ур. N», а не голая цифра: рядом у «Забрать награды» своё число на подарке, и две «1» читались одинаково
    // (разбор 16.11.2026)
    return `<div class="panel ss-mini ${s.claimable ? 'claim' : ''} ${s.premium ? 'prem' : ''}" data-a="seasonOpen">
      <div class="ss-top">
        <span class="ss-emb"><img class="rw-img ic-img" src="${seasonLook(s.id).shield}" alt="" width="160" height="160" decoding="async"><b title="${$t('Уровень пропуска')}">${$t('ур. {0}', s.tier)}</b></span>
        <span class="ss-tt"><b class="ss-mini-t">${$t('Сезон {0}{1}', s.id, s.premium ? ` <i class="ss-crown">${CROWN}</i>` : '')}</b><small>${$t('ещё {0}', fmtLeft(s.endsAt - now()))}</small></span>
      </div>
      <div class="ss-bar ss-xl"><i style="width:${p * 100}%"></i><b>${maxed ? $t('максимум') : `${inTier} / ${s.perTier}`}</b></div>
      ${nextLine}
    </div>`;
  }

  // «После сезона»: с какого острова игрок начнёт следующий (26.11.2026, хозяин игры: «после сезона я хочу чтобы
  // пользователей сбросило на начало того острова который соответствует макс силы колоды в целом этого игрока»; сервер —
  // season.js seasonStartView). Остров по силе сильнейшей команды, трофеи «сейчас → после сброса» и шкала силы до порога
  // следующего острова; игроку не выше начала своего острова — «Трофеи останутся» и какой остров ему по силе (шкалы нет:
  // сначала до него надо дойти). Правило — по «?»: строки раскрываются в той же плашке (seasonStartHow), окно сезона под
  // ней никуда не уходит. До этого здесь стояла строка «В конце сезона трофеи выше 2 000 срезаются наполовину».
  function seasonStartHtml(st) {
    if (!st) return ''; // старый сервер
    const have = S.me.trophies, drop = !st.keep && have > st.from;
    const nx = st.next;
    // шкала — от порога своего острова до порога следующего; стартовая команда слабее порога первого — шкала у нуля
    const part = nx ? Math.max(0.03, Math.min(1, (st.power - st.base) / Math.max(1, nx.power - st.base))) : 1;
    const how = [
      [$t('Сброс'), $t('В конце сезона трофеи возвращаются к началу острова, который по силе твоим тянкам.')],
      [$t('Сила'), $t('Пять сильнейших тянок из всех твоих — как «Собрать сильнейшую». Кто стоит в команде, не важно.')],
      [$t('Только вниз'), $t('Трофеев меньше, чем у этого острова, — они остаются.')],
      [$t('Остаётся'), $t('Награды, путь наград и всё, что уже открыто.')],
    ];
    return `<div class="ss-next${drop ? ' drop' : ''}">
        <div class="ss-next-top">
          <div class="ss-next-art" style="background-image:url('${islandArt(st.island)}')"></div>
          <div class="grow"><small>${drop ? $t('Новый сезон начнёшь с') : $t('После сезона')}</small>
            <b>${drop ? esc(st.name) : $t('Трофеи останутся')}</b>
            <span class="ss-next-chips"><span class="ss-next-chip tr">${trophySm}${drop ? `<s>${fmt(have)}</s><i aria-hidden="true">→</i><b>${fmt(st.from)}</b>` : `<b>${fmt(have)}</b>`}</span><span class="ss-next-chip">${$t('сила лучшей команды {0}', `<b>${fmt(st.power)}</b>`)}</span></span></div>
          <button class="ss-next-q" data-a="seasonStartHow" aria-expanded="false" aria-label="${$t('Как считается сброс')}">?</button>
        </div>
        ${!drop ? `<div class="ss-next-up"><small>${have < st.from ? $t('По силе твой остров — «{0}»: ты до него ещё не дошёл', esc(st.name)) : $t('Ты у начала своего острова по силе — «{0}»', esc(st.name))}</small></div>`
        : nx ? `<div class="ss-next-up"><div class="ss-next-bar"><i style="width:${(part * 100).toFixed(1)}%"></i></div>
          <small>${$t('Следующий — «{0}»: ещё {1} силы', esc(nx.name), `<b>${fmt(Math.max(1, nx.power - st.power))}</b>`)}</small></div>`
        : `<div class="ss-next-up"><small>${$t('Выше острова пока нет')}</small></div>`}
        <div class="ss-next-how" hidden>${how.map(([k, t]) => `<div><b>${k}</b><span>${t}</span></div>`).join('')}</div>
      </div>`;
  }
  async function openSeason(first = false) {
    const v = await api('season');
    const maxed = v.tier >= v.tiers;
    const inTier = maxed ? v.perTier : v.points - v.tier * v.perTier;
    const p = inTier / v.perTier;
    const pf = v.pointsFor;
    const ov = v.over; // старый сервер — без сундуков сезона
    const claimable = v.track.reduce((n, t) => n + (t.tier <= v.tier ? (!t.freeDone) + (v.premium && !t.premDone) : 0), 0) + (ov?.ready ? 1 : 0);
    // Уровни, открытые с прошлого показа окна (разбор экрана: «Небольшую анимацию открытия нового уровня»): последний показанный
    // уровень сезона — в localStorage (удобство одного телефона: пропал — просто ничего не сыграет); первый показ сезона молчит
    let seenT = null;
    try { const sn = JSON.parse(localStorage.getItem('uwuPassSeen') || 'null'); if (sn && sn.s === v.id && Number.isFinite(sn.t)) seenT = sn.t; } catch {}
    try { localStorage.setItem('uwuPassSeen', JSON.stringify({ s: v.id, t: v.tier })); } catch {}
    const fresh = (tier) => first && seenT !== null && tier > seenT && tier <= v.tier;
    // «искры на обычных уровнях компактнее, редкие награды крупнее»: плитка только с искрами — в одну строку (.sm)
    const sm = (r) => !!(r && r.iskry && !r.essence && !r.pick && !r.frame && !r.ticketsStd && !r.ticketsVerse);
    const cell = (t, prem) => {
      const r = prem ? t.prem : t.free;
      const done = prem ? t.premDone : t.freeDone;
      const open = t.tier <= v.tier;
      const st = done ? 'done' : !open ? 'future' : prem && !v.premium ? 'locked' : 'ready';
      const act = st === 'ready' ? ` data-a="passClaim" data-t="${t.tier}" data-p="${prem ? 1 : 0}"` : '';
      const mark = st === 'done' ? `<span class="ss-mark ok">${CHECK}</span>` : prem && !v.premium ? $t('<img class="ss-lock" src="/visuals/icons/lock.webp?v=1" alt="закрыто">') : '';
      // премиум до покупки — .lk (светлее прежнего, маленький замок); Legendary и Mythic премиума, пока не забраны, — .val:
      // в полную силу, с ореолом цвета редкости (разбор экрана 16.11.2026: «Игрок должен видеть, что именно он упускает»)
      const val = prem && (st === 'future' || st === 'locked') && r?.pick && (r.pick.rarity === 'legendary' || r.pick.rarity === 'mythic');
      // ключевые уровни 5, 10, 15, 20 — .key (пока не открыты или ждут премиума), последний — .fin, финал пропуска («Уровни 5,
      // 10, 15 и 20 должны быть особенными … 20-й уровень с Mythic на выбор и рамкой должен стать визуальной кульминацией»)
      const key = t.tier % 5 === 0 && (st === 'future' || st === 'locked'), fin = t.tier === v.tiers && st !== 'done';
      return `<div class="ss-cell ${prem ? 'prem' : 'free'} ${st} ${big(r) ? 'big' : ''}${prem && !v.premium ? ' lk' : ''}${val ? ' val' : ''}${key ? ' key' : ''}${fin ? ' fin' : ''}${sm(r) ? ' sm' : ''}"${val ? ` style="--rc:${fx.RARITY_COLOR[r.pick.rarity]}"` : ''}${act}>${fin && prem ? '<img class="ss-fin-crown" src="/visuals/profile/crown.webp" alt="">' : ''}${rewardTile(r)}${mark}${st === 'ready' ? $t('<span class="ss-take">взять</span>') : ''}</div>`;
    };
    const rows = v.track.map((t, i) => {
      const pos = t.tier <= v.tier ? 'passed' : t.tier === v.tier + 1 ? 'next' : '';
      const fill = t.tier <= v.tier ? 1 : t.tier === v.tier + 1 ? p : 0;
      // текущий уровень — .cur (свечение узла), открытые с прошлого раза — .fresh (узел «открывается», по очереди — --fi)
      return `<div class="ss-row ${pos} ${t.tier % 5 === 0 ? `mile ms${t.tier / 5}` : ''} ${t.tier === v.tiers ? 'final' : ''}${t.tier === v.tier ? ' cur' : ''}${fresh(t.tier) ? ' fresh' : ''}" style="--k:${i};--f:${fill}${fresh(t.tier) ? `;--fi:${t.tier - seenT - 1}` : ''}">
        ${cell(t, false)}
        <div class="ss-mid"><div class="ss-node"><span>${t.tier}</span>${t.tier % 5 === 0 ? `<i class="ss-chest">${RW(t.tier === v.tiers ? 'chest-3' : t.tier >= 10 ? 'chest-2' : 'chest-1')}</i>` : ''}</div>${pos === 'next' ? `<em class="ss-here">${inTier}/${v.perTier}</em>` : ''}</div>
        ${cell(t, true)}
      </div>`;
    }).join('');
    const isl = v.bestIsland;
    // Премиум-пропуск (разбор экрана: «добавил бы небольшую строку с главными преимуществами … Кнопка должна прямо говорить,
    // что произойдёт. Одной цены 450 ★ немного недостаточно»): что даёт вторая линия — фишками, посчитано по самой дорожке
    const pr = v.track.map((t) => t.prem).filter(Boolean);
    const legN = pr.reduce((n, r) => n + (r.pick && !r.pick.full && r.pick.rarity === 'legendary' ? (r.pick.count || 1) : 0), 0);
    const banN = pr.reduce((n, r) => n + (r.ticketsVerse || 0), 0);
    const perks = [
      pr.some((r) => r.pick?.full && r.pick.rarity === 'mythic') && `<span class="ss-perk my"><i>${IC('mythic-heart')}</i>${$t('Mythic на выбор')}</span>`,
      pr.some((r) => r.frame) && `<span class="ss-perk"><i>${PERK_FRAME}</i>${$t('Рамка сезона')}</span>`,
      legN && `<span class="ss-perk lg"><i>${ICON.shardOf(fx.RARITY_COLOR.legendary)}</i>${$t('Оск. Legendary ×{0}', legN)}</span>`,
      banN && `<span class="ss-perk"><i>${RW('ticket-verse')}</i>${$t('Крутки баннера ×{0}', banN)}</span>`,
    ].filter(Boolean).join(''); // «Бой ×2» здесь был до 21.11.2026 — убран целиком («давай уберем 2х бой полностью»)
    // щит в шапке — без цифры уровня (16.11.2026, «давай уберем 1 с щита»): уровень пропуска — в строке «N/300 до …» и на дорожке
    // фон шапки и щит — свои у каждого сезона (seasonLook в cosmetics.js, 26.11.2026: 2-й сезон — «Первый снег»)
    const look = seasonLook(v.id);
    openSheet(`<div class="ss-sheet ${v.premium ? 'prem' : ''}${first ? ' ss-first' : ''}">
      <button class="x" data-a="closeSheet">${ICON.close}</button>
      <div class="ss-hero">
        <div class="ss-hero-bg" style="background-image:url('${look.hero}')"></div>
        <i class="ss-shine"></i>
        <div class="ss-star"><img src="${look.shield}" alt="" width="160" height="160"></div>
        <div class="ss-hero-txt">
          <span class="ss-kicker">${$t('Пропуск сезона')}</span>
          <h2 class="ss-title">${$t('Сезон {0}', v.id)}</h2>
          <div class="ss-chips"><span class="ss-chip">${$t('ещё {0}', fmtLeft(v.endsAt - now()))}</span>${v.premium ? $t('<span class="ss-chip gold"><img src="/visuals/icons/crown-premium.webp?v=1" alt="">премиум</span>') : ''}</div>
          <div class="ss-bar ss-bar2"><i style="width:${p * 100}%"></i></div>
          <div class="ss-left">${maxed ? $t('Пропуск пройден целиком') : `<b>${inTier}/${v.perTier}</b> ${$t('до {0}-го уровня', v.tier + 1)}`}</div>
        </div>
      </div>
      ${pf ? `<div class="ss-earn2">${[['icons/task-battles', $t('бой'), pf.battle], ['icons/trophy', $t('победа'), pf.battle + pf.win], ['icons/scroll', $t('задание'), pf.task], ['icons/calendar', $t('вход'), pf.login]]
        .map(([ic, t, n], k) => `<div style="--k:${k}"><img src="/visuals/${ic}.webp?v=2" alt=""><b>+${n}</b><small>${t}</small></div>`).join('')}</div>` : ''}
      <div class="ss-isl">
        <div class="ss-isl-art" style="background-image:url('${islandArt(isl)}')"></div>
        <div class="grow"><small class="muted">${$t('Награда за лучший остров сезона')}</small><b>${esc(v.bestIslandName)}</b><span class="ux-rws">${rewardPills(v.reward)}</span></div>
        <img class="ss-casket-art" src="/visuals/icons/jewelbox.webp?v=1" alt="" width="84" height="84">
      </div>
      ${seasonStartHtml(v.start)}
      <button class="btn block share-btn" style="margin:10px 0" data-a="shareOverview" data-kind="season">${$t('Поделиться сезоном')}</button>
      ${v.premium ? '' : `<div class="ss-buy">
        <i class="ss-shine"></i>
        <img class="ss-buy-crown" src="/visuals/icons/crown-premium.webp?v=1" alt="">
        <div class="grow"><b>${$t('Премиум-пропуск')}</b><span class="small">${$t('Вторая линия наград на всех {0} уровнях', v.tiers)}</span></div>
        ${perks ? `<div class="ss-perks">${perks}</div>` : ''}
        ${v.premiumStars ? passBuyBtn(v) : ''}
      </div>`}
      <div class="ss-lanes"><span class="ss-lane">${$t('Бесплатно')}</span><span></span><span class="ss-lane gold"><img src="/visuals/${v.premium ? 'icons/crown-premium.webp?v=1' : 'icons/lock.webp?v=1'}" alt="">${$t('Премиум')}</span></div>
      <div class="ss-track">${rows}</div>
      ${ov ? `<div class="ss-over ${ov.ready ? 'ready' : ''}">
        <i class="ss-over-ic">${RW('chest-2')}</i>
        <div class="grow"><b>${$t('Сундук сезона{0}', ov.earned ? ` ${$t('· открыто {0}', ov.earned - ov.ready)}` : '')}</b>
          <span class="small muted">${$t('После {0}-го уровня — за каждые {1} очков: {2}', v.tiers, fmt(ov.perTier), rewardText(ov.reward))}</span>
          ${maxed ? `<div class="ss-bar"><i style="width:${(ov.inBox / ov.perTier) * 100}%"></i></div><small class="muted">${ov.inBox} / ${ov.perTier}</small>` : ''}</div>
        ${ov.ready ? `<button class="btn primary" data-a="passOver">${$t('Открыть{0}', ov.ready > 1 ? ` · ${ov.ready}` : '')}</button>` : ''}
      </div>` : ''}
      ${claimable ? `<div class="ss-claimbar"><button class="btn primary" data-a="passClaimAll">${$t('Забрать всё')}<em>${claimable}</em></button></div>` : ''}
    </div>`);
    if (first) {
      const sheet = $('#overlay .sheet');
      const row = sheet && (sheet.querySelector('.ss-cell.ready')?.closest('.ss-row') || sheet.querySelector('.ss-row.next'));
      // «Автоматическую прокрутку к текущему уровню при входе, если игрок уже далеко продвинулся» — была, но мгновенная, и её
      // не замечали; теперь окно выезжает и само плавно едет к уровню (в «меньше движения» и лёгком режиме — сразу)
      if (row && v.tier > 2) {
        const calm = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
        setTimeout(() => {
          if (!sheet.isConnected || sheet.scrollTop > 8) return; // игрок уже листает сам
          sheet.scrollTo({ top: Math.max(0, row.getBoundingClientRect().top - sheet.getBoundingClientRect().top + sheet.scrollTop - sheet.clientHeight * 0.45), behavior: calm ? 'auto' : 'smooth' });
        }, calm ? 0 : 420);
      }
    }
  }
  function seasonReport() {
    const r = S.me.seasonReport;
    if (!r) return false;
    // награды сезона — отдельными плитками
    const parts = [];
    const rw = r.rewards || {};
    if (rw.iskry) parts.push({ iskry: rw.iskry });
    if (rw.ticketsStd) parts.push({ ticketsStd: rw.ticketsStd });
    if (rw.ticketsVerse) parts.push({ ticketsVerse: rw.ticketsVerse });
    if (rw.pick) parts.push({ pick: rw.pick });
    const isl = S.roster.islands[r.bestIsland];
    fx.seasonEnd({
      season: r.season, place: r.place || 0, islandName: esc(isl?.name || ''), islandArt: islandArt(r.bestIsland),
      avatarHtml: playerAvaCard(myAva(), { preview: true, noVerse: true }),
      before: r.trophiesBefore, after: r.trophiesAfter,
      // сброс увёл трофеи вниз — сцена пишет, с какого острова начинается сезон (остров по силе команды; старый отчёт — без start)
      startName: r.start && r.trophiesAfter < r.trophiesBefore ? esc(S.roster.islands[r.start.island]?.name || '') : '',
      rewards: parts.map((x, k) => `<div class="se-chip" style="--k:${k}">${rewardTile(x)}</div>`).join(''),
      title: r.title ? esc(S.me.profile.titleNames[r.title] || r.title) : '',
      shareable: !!shareSeason,
    }).then(async (action) => {
      await api('season/report-seen', {}, { silent: true }).catch(() => {});
      render();
      if (action === 'share') await shareSeason(r).catch(() => toast($t('Не удалось подготовить сторис. Попробуй ещё раз из сезона.'), true));
    });
    return true;
  }


  // ---------------- лидеры ----------------
  // ---------------- таблица лидеров ----------------
  const plural = i18nPlural; // склонение по числу; на английском — две формы (i18n.js)
  const trophiesWord = (n) => plural(n, 'трофей', 'трофея', 'трофеев');
  const islandName = (i) => S.roster.islands?.[i]?.name || '';
  const isl = (i) => (i === undefined || i === null ? '' : `<i class="lb-isl" style="background-image:url(${islandArt ? islandArt(i) : ''})" title="${esc(islandName(i))}"></i>`);
  const ava = (p, cls = '') => `<div class="ava ${cls}${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}</div>`;
  const gapText = (me, unit, kind) => {
    if (!me?.place) return '';
    if (me.place === 1) return $t('Ты на первом месте');
    if (!me.gap) return '';
    const word = kind === 'week' ? plural(me.gap, 'победа', 'победы', 'побед') : kind === 'likes' ? plural(me.gap, 'лайк', 'лайка', 'лайков')
      : /^(трофеи|trophies)$/.test(unit) ? trophiesWord(me.gap) : '';
    return `${$t('До {0}-го места — {1} {2}', me.place - 1, fmt(me.gap), word)}`.trim();
  };

  // Кубки и место на арене — одной плашкой (16.11.2026, разбор: «над артом острова тесно… соединить кубки и место в одну плашку
  // „526 🏆 · 1-е из 48“, чтобы арт дышал»; до этого — две плашки: кубки и «Место N из M» со строкой «Ты на вершине» / «до N-го —
  // X 🏆», та строка осталась в таблице лидеров). Слева кубки на золоте, справа медаль места (1–3 — медали подиума, дальше — кубок)
  // и «1-е из 48»; нажатие — таблица лидеров. Место от 1 000 — без «из N», длинные числа мельче: иначе на 360 px плашка не влезает.
  // Данные — запрос «rank» (лёгкий), не чаще раза в 30 секунд и заново, когда изменились трофеи.
  function rankPill(troHtml) {
    const r = S.rank;
    const stale = !r || (!r.failed && (r.value !== S.me.trophies || now() - r.at > 30000));
    if (stale && !S.rankLoading) {
      S.rankLoading = true;
      api('rank', {}, { silent: true })
        .then((d) => { S.rank = { ...d, at: now() }; })
        .catch(() => { S.rank = { failed: true, at: now() }; })
        .finally(() => { S.rankLoading = false; if (S.tab === 'arena' && !S.battle) render(false, true); }); // тихо: место то же — экран не собирается заново
    }
    const p = r && !r.failed && r.place !== undefined ? r : null;
    const long = p && (p.place >= 100 || p.total >= 1000);
    const place = r?.failed ? `<span class="trp-place"><b>${$t('Лидеры')}</b></span>`
      : p ? `<span class="trp-place${long ? ' long' : ''}"><i class="trp-md" aria-hidden="true">${p.place <= 3 ? IC(`place-${p.place}`) : IC('trophy')}</i><span class="trp-t"><b>${$t('{0}-е', fmt(p.place))}</b>${p.place < 1000 ? `<small>${$t('из {0}', fmt(p.total))}</small>` : ''}</span></span>`
        : '<span class="trp-place ghost"></span>';
    // стрелка — плашка ведёт в таблицу лидеров (разбор арены 16.11.2026, п. 2: «выглядит как простая цифра»)
    return `<button class="tro-pill" data-a="leaderboard" aria-label="${$t('Таблица лидеров')}"><span class="tro">${troHtml}</span>${place}<i class="trp-go" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></i></button>`;
  }

  // Тело таблицы лидеров — разбор 17.11.2026 («Все пункты»): разделы значками в один ряд, сезон — только в «Трофеях» и с твоим
  // местом, подиум на сцене с нарисованными пьедесталами (profile/podium-2.webp: золото, серебро, бронза — аватары стоят на них,
  // медаль — на передней стенке), строки с остров(ом) и значком у числа, черты порогов сезона, своя строка — прилипает к низу.
  // Разделы — с 18.11.2026 (хозяин игры: «1 2 3 4 топ гильдий по уровню»): «Трофеи» с переключателем «Все · Мой остров · Друзья»
  // (отдельной вкладки «Друзья» нет), «Босс дня» вместо «Испытаний» (сегодняшний босс: выше ступень, при равной — меньше ходов;
  // обнуляется в полночь вместе с боссом), «Неделя» вместо «Карт» (победы на арене с понедельника), «Лайки» и «Гильдии» по
  // уровню — тем, кому гильдии открыты (закрытый тест, game/beta.js). Сервер — leaderboards в game/social.js.
  const TRO = () => [['trophies', $t('Все')], ['island', $t('Мой остров')], ['friends', $t('Друзья')]];
  const isTro = (k) => TRO().some(([x]) => x === k);
  const guildsOn = () => !!S.roster?.guild && S.me?.features?.guild !== false;
  // по-английски «Boss of the day» в колонку 58 px (360 px) не помещается — на вкладке «Boss», имя и смена — в заголовке раздела
  // Бездна (03.12.2026, public/abyss.js) закрыла Испытания: вместо «Босса дня» — звёзды Бездны этой недели (сервер — lb_abyss)
  const abyssOn = () => !!S.me?.abyss?.on;
  const lbKinds = () => [['trophies', $t('Трофеи'), 'trophy'],
    abyssOn() ? ['abyss', $t('Бездна'), 'star-gold'] : ['boss', lang() === 'en' ? $t('Босс') : $t('Босс дня'), 'boss-move'], ['week', $t('Неделя'), 'swords'], ['likes', $t('Лайки'), 'like'],
    ...(guildsOn() ? [['guilds', $t('Гильдии'), 'guard']] : [])];
  // что просить у сервера: у «Трофеев» — выбранное переключателем (S.lbScope)
  const lbReq = (kind) => (kind === 'trophies' && isTro(S.lbScope) ? S.lbScope : kind);
  const lbUnitIc = (k) => `<img class="lb-u" src="/visuals/icons/${{ likes: 'like', week: 'swords', abyss: 'star-gold' }[k] || 'trophy'}.webp?v=1" alt="">`;
  const STEPS = ['I', 'II', 'III', 'IV', 'V'];
  const gem = (g, cls = '') => `<div class="ava lb-gem${cls ? ` ${cls}` : ''}">${emblemHtml(g.emblem)}</div>`;
  function lbBody(lb) {
    const k0 = lb.kind;
    const guilds = k0 === 'guilds';
    const top = lb.top || [];
    const me = lb.me || {};
    const unit = lbUnitIc(k0);
    const score = (x) => {
      if (k0 === 'boss') return x.value ? `<span class="lb-step"><b>${$t('Ступень {0}', STEPS[x.value - 1] || fmt(x.value))}</b><small>${$t('за {0} {1}', fmt(x.turns), plural(x.turns, 'ход', 'хода', 'ходов'))}</small></span>` : '—';
      if (guilds) return x.level ? `<span class="lb-glv">${$t('ур. {0}', x.level)}</span>` : '—';
      return unit + fmt(x.value ?? 0);
    };
    // п. 2: сезон — только в «Трофеях» (награды сезона — за трофеи): твоё место и сколько трофеев до порога
    let seasonLine = '';
    const season = S.me.season;
    if (season && k0 === 'trophies') {
      const at = (n) => top.find((x) => x.place === n)?.value;
      const mine = me.value ?? S.me.trophies;
      const need = (n) => { const v = at(n); return v === undefined ? null : Math.max(1, v - mine + 1); };
      const rank = me.place ? $t('Ты на {0}-м месте', fmt(me.place)) : $t('Пока не в списке');
      let reward = $t('Топ-10 получат титул «Мисс сезона», топ-100 — «Икона сезона»');
      if (me.place && me.place <= 10) {
        reward = $t('Удержись в топ-10, чтобы получить титул «Мисс сезона»');
      } else if (me.place && me.place <= 100) {
        const gap = need(10);
        reward = $t('В топ-100 твой титул — «Икона сезона»');
        if (gap) reward += ' · ' + $t('До топ-10 ещё {0} {1}', fmt(gap), trophiesWord(gap));
      } else if (me.place && need(100)) {
        const gap = need(100);
        reward = $t('До титула «Икона сезона» ещё {0} {1}', fmt(gap), trophiesWord(gap));
      }
      seasonLine = `<div class="lb-season"><b>${rank}${me.place && me.total ? ' ' + $t('из {0}', fmt(me.total)) : ''}</b><small>${$t('До конца сезона {0} — {1}', season.id, fmtLeft(season.endsAt - now()))}</small><p>${reward}</p></div>`;
    }
    // п. 4: заголовок раздела — фразой; у «Босса дня» — портрет сегодняшнего босса, правило места и когда смена
    const head = k0 === 'island' ? `${$t('Остров «{0}»{1}', esc(lb.island?.name || islandName(S.me.island?.index)), me.total ? ` · ${fmt(me.total)} ${plural(me.total, 'игрок', 'игрока', 'игроков')}` : '')}`
      : k0 === 'friends' ? $t('Ты и твои друзья')
        : k0 === 'boss' ? (lb.boss ? `<div class="lb-boss"><img src="/visuals/bosses/xs/${esc(lb.boss.id)}.webp" alt="" width="168" height="168"><span><b>${esc(lb.boss.name)}</b><small>${$t('Выше — кто прошёл ступень выше, при равной — за меньше ходов')}</small><small>${$t('Новый босс через {0}', fmtLeft(lb.endsAt - now()))}</small></span></div>` : '')
          : k0 === 'week' ? `${$t('Победы на арене с понедельника')} · ${$t('новая неделя через {0}', fmtLeft(lb.endsAt - now()))}`
            : k0 === 'abyss' ? `${$t('Звёзды Бездны с пятницы, из {0}', lb.max || 36)} · ${$t('новая неделя через {0}', fmtLeft(lb.endsAt - now()))}`
            : guilds ? $t('Гильдии по уровню{0}', me.total ? ` · ${fmt(me.total)}` : '')
              : k0 === 'likes' ? $t('Больше всех лайков за всё время')
                : ''; // «Все игроки · N» убрано (01.12.2026, хозяин игры: «убери эту надпись все игроки»): число игроков — в «из N» выше
    // п. 9: подиум — на нарисованных пьедесталах (2-е место слева, 1-е по центру, 3-е справа), медаль — на передней стенке; ник — над
    // аватаром на табличке в кольце металла места («давай переделаем ники сделаем сверху и оформим»), кубки — подписью под пьедесталом.
    // У гильдий — эмблема вместо аватара и название вместо ника; нажатие — карточка гильдии (gOpen, public/guild.js)
    const hasPodium = top.length >= 3;
    const trio = hasPodium ? [top[1], top[0], top[2]] : [];
    const open = (x) => (guilds ? `data-a="gOpen" data-id="${x.id}"` : `data-a="playerOpen" data-id="${x.id}"`);
    const mine = (x) => (guilds ? !!me.id && x.id === me.id : x.id === S.me.id);
    const podium = hasPodium ? `<div class="lb-podium">${trio.map((x, k) => {
      const place = [2, 1, 3][k];
      return `<div class="pd pd${place} ${mine(x) ? 'me' : ''}" ${open(x)}>
        <div class="pd-name"><span><b class="${x.nickColor ? 'nick-color' : ''}">${esc(guilds ? x.name : x.nick)}</b></span></div>
        ${place === 1 ? '<i class="pd-hop"><img class="pd-crown" src="/visuals/icons/crown-premium.webp?v=1" alt=""></i>' : ''}${guilds ? gem(x, 'pd-ava') : ava(x, 'pd-ava')}
        <img class="pd-medal" src="/visuals/icons/place-${place}.webp?v=2" alt="${place}" width="160" height="160">
      </div>`;
    }).join('')}</div>` : '';
    const names = hasPodium ? `<div class="lb-pdn">${trio.map((x, k) => {
      const place = [2, 1, 3][k];
      return `<div class="pdn pdn${place} ${mine(x) ? 'me' : ''}" ${open(x)}><span class="pdn-val">${score(x)}</span></div>`;
    }).join('')}</div>` : '';
    // п. 5: вторая строка — остров (в «Мой остров» он у всех один — строки нет), у гильдии — сколько в ней игроков;
    // п. 3: пороги сезона чертой, 4–10 — золотая кайма
    const cut = (text) => `<div class="lb-cut"><span>${text}</span></div>`;
    const sub = (x) => (guilds ? `<div class="lb-sub"><span>${$t('участников: {0} / {1}', x.count, x.max)}</span></div>`
      : k0 === 'island' ? '' : `<div class="lb-sub">${isl(x.island)}<span>${esc(islandName(x.island))}</span></div>`);
    // п. 6: своя строка — прилипает к низу экрана (lbWatchMine); у гильдий — своя гильдия.
    // 23.11.2026 (хозяин игры: «эта плашка встает на свое место, типа, на котором ты»): ты в списке — плашка и есть твоя
    // строка, стоит в нём на своём месте и прилипает к меню, пока до неё не долистал; место ниже списка — плашка в конце,
    // после «…»; на подиуме — после списка, как раньше (прячется, когда подиум виден)
    const meRow = (cls = '') => (guilds
      ? `<div class="lb-mine${cls}" ${open(me)}>
      <div class="pl"><span>${me.place ? fmt(me.place) : '—'}</span></div>${gem(me)}
      <div class="grow"><div style="font-weight:700">${esc(me.name || '')}</div><div class="lb-sub"><span>${$t('Твоя гильдия{0}', me.total ? ` · ${$t('из {0}', fmt(me.total))}` : '')}</span></div></div>
      <b>${score(me)}</b>
    </div>`
      : `<div class="lb-mine${cls}">
      <div class="pl"><span>${me.place ? fmt(me.place) : '—'}</span></div>${ava({ ...me, avatar: me.avatar ?? S.me.profile.avatar, frame: me.frame ?? S.me.profile.frame })}
      <div class="grow"><div style="font-weight:700">${$t('Ты{0}', me.place && me.total ? ` <span class="muted">${$t('· из {0}', fmt(me.total))}</span>` : '')}</div><div class="lb-sub">${esc(gapText(me, lb.unit, k0) || (me.place ? '' : $t('Пока не в списке')))}</div></div>
      <b>${score(me)}</b>
    </div>`);
    // своей строки нет, когда сравнивать не с кем (пустой раздел) и когда в разделе до трёх участников и ты на подиуме — иначе
    // спрятанная строка оставляла под коротким разделом пустое место; у гильдий — пока ты не в гильдии
    const meShown = top.length > 0 && !(guilds && !me.id) && !(top.length <= 3 && top.some(mine));
    const listed = top.slice(hasPodium ? 3 : 0);
    const inRows = meShown && listed.some(mine);
    const rows = listed.map((x, k) => (inRows && mine(x) ? meRow(' in') : `<div class="lb${mine(x) ? ' me' : ''}${k0 === 'trophies' && x.place <= 10 ? ' t10' : ''}" style="--k:${Math.min(k, 14)}" ${open(x)}><div class="pl"><span>${x.place}</span></div>${guilds ? gem(x) : ava(x)}
        <div class="grow"><div class="${x.nickColor ? 'nick-color' : ''}" style="font-weight:600">${esc(guilds ? x.name : x.nick)}</div>${sub(x)}</div><b>${score(x)}</b></div>`)
      + (k0 === 'trophies' && x.place === 10 ? cut($t('топ-10 · титул «Мисс сезона»')) : '')
      + (k0 === 'trophies' && x.place === 100 ? cut($t('топ-100 · «Икона сезона»')) : '')).join('');
    // не в списке: плашка после него; между последним в списке и твоим местом есть другие — «…»
    const onPodium = hasPodium && top.slice(0, 3).some(mine);
    const lastPlace = top.length ? top[top.length - 1].place : 0;
    const tail = !meShown || inRows ? ''
      : `${!onPodium && me.place > lastPlace + 1 ? '<div class="lb-gap" aria-hidden="true"><i></i><i></i><i></i></div>' : ''}${meRow()}`;
    // п. 7, 8: пустые и маленькие разделы — своими словами
    const empty = k0 === 'boss'
      ? emptyGuide('lb', $t('Сегодня его ещё никто не победил'), $t('Победи босса дня на любой ступени — и займёшь первое место'), S.me.trials?.open ? `<button class="btn primary" data-a="trialsOpen">${$t('Испытания')}</button>` : '')
      : k0 === 'abyss'
        ? emptyGuide('lb', $t('На этой неделе звёзд пока нет'), $t('Возьми звезду в Бездне — и займёшь первое место'), S.me.abyss?.open ? `<button class="btn primary" data-a="abyssOpen">${$t('Бездна')}</button>` : '')
      : k0 === 'week'
        ? emptyGuide('lb', $t('На этой неделе побед пока нет'), $t('Победи на арене — и займёшь первое место'), $t('<button class="btn primary" data-a="tab" data-t="arena">На арену</button>'))
        : guilds
          ? emptyGuide('lb', $t('Гильдий пока нет'), $t('Создай первую — и она встанет на вершину'), `<button class="btn primary" data-a="tab" data-t="guild">${$t('К гильдиям')}</button>`)
          : k0 === 'likes'
            ? emptyGuide('lb', $t('Лайков пока нет'), $t('Лайки ставят в профилях — поставь лучших на витрину и позови друзей'), `<button class="btn primary" data-a="profTab" data-t="me">${$t('Витрина')}</button><button class="btn" data-a="shareRef">${$t('Позвать друга')}</button>`)
            : emptyGuide('lb', $t('Пока пусто'), $t('Здесь ещё никого нет. Сыграй бой на арене и займи первое место.'), $t('<button class="btn primary" data-a="tab" data-t="arena">На арену</button>'));
    const alone = k0 === 'island' && top.length === 1 ? `<div class="lb-alone">${$t('На острове «{0}» пока только ты — здесь будут все, кто до него дойдёт', esc(lb.island?.name || islandName(S.me.island?.index)))}</div>`
      : k0 === 'friends' && top.length < 3 ? `<div class="lb-alone"><span>${$t('Позови друзей — соревнуйтесь вместе')}</span><button class="btn primary" data-a="shareRef">${$t('Позвать друга')}</button></div>` : '';
    if (!S.pv) setTimeout(lbWatchMine, 0); // спрятанная соседняя страница (листание вкладок) — не на экране
    return `${seasonLine}
      ${head ? `<div class="lb-head">${head}</div>` : ''}
      ${hasPodium ? `<div class="lb-stage lb-moon">${podium}</div>${names}` : ''}
      ${top.length ? `<div class="lb-rows">${rows}</div>${alone}` : empty}
      ${tail}`;
  }
  // п. 6: своя плашка. Прилипла к меню (её место в списке ниже видимого — она наезжает на строку над собой) — класс stuck:
  // низ без скругления, тень вверх (23.11.2026). На подиуме плашка прячется, когда подиум виден.
  let lbObs = null, lbScroll = null;
  function lbWatchMine() {
    lbObs?.disconnect(); lbObs = null;
    const box = $('#content');
    if (lbScroll) { box?.removeEventListener('scroll', lbScroll); lbScroll = null; }
    const mine = $('.lb2 .lb-mine');
    if (!mine || !box) return;
    mine.classList.remove('seen');
    // что стоит в списке прямо над местом плашки: у обёртки строк (.lb-rows — display: contents) своей рамки нет — берём
    // её последнюю строку; плашка первая в строках — то, что над обёрткой (подиум)
    let prev = mine.previousElementSibling;
    if (!prev && mine.parentElement?.classList.contains('lb-rows')) prev = mine.parentElement.previousElementSibling;
    if (prev?.classList.contains('lb-rows')) prev = prev.lastElementChild || prev.previousElementSibling;
    let raf = 0;
    const dock = () => {
      raf = 0;
      if (!mine.isConnected) return;
      mine.classList.toggle('stuck', !!prev && mine.getBoundingClientRect().top < prev.getBoundingClientRect().bottom - 1);
    };
    lbScroll = () => { if (!raf) raf = requestAnimationFrame(dock); };
    box.addEventListener('scroll', lbScroll, { passive: true });
    // сразу и ещё раз, когда строки доедут (появление строк — до ~1,1 с: lbIn в fx.css)
    dock();
    setTimeout(dock, 1200);
    const mark = document.querySelector('.lb2 .pd.me');
    if (!mark || !window.IntersectionObserver) return;
    lbObs = new IntersectionObserver((es) => { for (const e of es) mine.classList.toggle('seen', e.isIntersecting); }, { root: box, threshold: 0.5 });
    lbObs.observe(mark);
  }
  async function loadLeaders(kind) {
    S.lbLoading = kind;
    let result;
    try { result = await api('leaderboard', { kind }); } catch { result = { failed: true }; }
    if (S.lbLoading !== kind) return;
    S.lb = { ...result, _k: kind };
    S.lbLoading = null;
    // render() без входа — почему, см. loadFriends
    if (S.tab === 'profile' && S.profTab === 'leaders') { render(); if (!S.subEnter && S.lbDir !== undefined) animIn('.lb2', S.lbDir); S.subEnter = false; S.lbDir = undefined; }
  }
  // ряд разделов и переключатель «Трофеев» — вне тела таблицы: пока список грузится, они стоят на месте
  function leadersPage() {
    const kinds = lbKinds();
    const kind = kinds.some(([k]) => k === S.lbKind) ? S.lbKind : 'trophies'; // гильдии закрыли посреди игры — к трофеям
    const req = lbReq(kind);
    const tabs = kinds.map(([k, label, ic]) => `<button class="${kind === k ? 'on' : ''}" aria-pressed="${kind === k}" data-a="lbKind" data-k="${k}"><i><img src="/visuals/icons/${ic}.webp?v=2" alt=""></i><span>${label}</span></button>`).join('');
    const scope = kind === 'trophies' ? `<div class="lb-scope" role="tablist">${TRO().map(([k, label]) => `<button type="button" role="tab" class="${req === k ? 'on' : ''}" aria-selected="${req === k}" data-a="lbScope" data-k="${k}">${label}</button>`).join('')}</div>` : '';
    let body;
    if (!S.lb || S.lb._k !== req) {
      if (S.lbLoading !== req && !S.pv) loadLeaders(req);
      body = skel('rows');
    } else if (S.lb.failed) {
      body = $t('<div class="panel small muted">Не удалось загрузить таблицу. Открой вкладку ещё раз.</div>');
    } else {
      body = lbBody(S.lb);
    }
    return `<div class="panel lb2"><div class="lb-kinds" style="--n:${kinds.length}">${tabs}</div>${scope}${body}</div>`;
  }
  // Раньше таблица открывалась окном; теперь это вкладка профиля «Лидеры». Из плашки места на арене и из паспорта — «Все»
  function openLeaderboard(kind = 'trophies') {
    closeSheet(); S.tab = 'profile'; S.profTab = 'leaders'; S.lbKind = kind; if (kind === 'trophies') S.lbScope = 'trophies'; S.lb = null; render();
  }

  // ---------------- «Похвастаться» ----------------
  // sq — кнопка на экране показа одной крутки (app.js singleInfo): её ловит сам экран (data-sq), закрывается, и только
  // потом открывается окно «Похвастаться» (28.11.2026, хозяин игры: «чот не работает кнопка похвастаться на основном
  // у меня», «это на одиночной крутке только»: с data-a окно с картинкой для сторис открывалось под экраном показа,
  // и его не было видно)
  function bragButton(results, sq = false) {
    const best = results.filter((r) => rIdx(r.rarity) <= 1).sort((a, b) => rIdx(a.rarity) - rIdx(b.rarity))[0];
    if (!best) return '';
    return `<button class="btn gold block" style="margin-top:8px" ${sq ? 'type="button" data-sq="brag"' : 'data-a="brag"'} data-id="${best.id}">${$t('Похвастаться: {0}{1}', esc(S.CARDS[best.id].name), S.me.bragToday ? '' : ` · +${S.roster.brag.iskry} ${plural(S.roster.brag.iskry, 'искра', 'искры', 'искр')}`)}</button>`;
  }

  // ---------------- клики ----------------
  const refreshFriends = async () => { S.friends = await api('friends'); render(); };
  const handlers = {
    profTab: (d) => { const changed = S.profTab !== d.t; S.profTab = d.t; S.subEnter = changed; if (d.t === 'friends') S.friends = null; if (d.t === 'leaders') S.lb = null; render(changed); },
    friendAdd: async () => {
      const q = $('#friendq')?.value;
      const r = await api('friends/add', { query: q });
      toast(r.accepted ? `${$t('{0} теперь в друзьях', r.nick)}` : `${$t('Заявка отправлена: {0}', r.nick)}`);
      if ($('#overlay .sheet #friendq')) closeSheet(); // добавили из окна «Добавить друга» — окно закрывается
      await refreshFriends();
    },
    friendAddId: async (d) => { const r = await api('friends/add', { query: d.id }); toast(r.accepted ? $t('Теперь вы друзья') : $t('Заявка отправлена')); openPlayer(Number(d.id)); },
    friendAccept: async (d) => { await api('friends/accept', { id: Number(d.id) }); toast($t('Теперь вы друзья')); if ($('.sheet')) openPlayer(Number(d.id)); else await refreshFriends(); },
    friendDecline: async (d) => { await api('friends/decline', { id: Number(d.id) }); await refreshFriends(); },
    // «Удалить из друзей» в карточке игрока — со второго нажатия: первое меняет строку на вопрос
    friendRemoveAsk: (d, el) => { el.dataset.a = 'friendRemove'; el.classList.add('ask'); el.textContent = $t('Точно удалить из друзей? Нажми ещё раз'); },
    friendRemove: async (d) => { await api('friends/remove', { id: Number(d.id) }); closeSheet(); toast($t('Удалён из друзей')); if (S.profTab === 'friends') await refreshFriends(); },
    // «Подарить всем» (п. 3): один запрос — всем, кому сегодня ещё не подарено
    giftAll: async (d, el) => { const at = el.getBoundingClientRect(); const r = await api('friends/gift-all'); fx.claimBurst(at, '#ec8fff'); fx.notifyHaptic('success'); toast($t('Подарки отправлены: {0}', r.sent)); await refreshFriends(); },
    friendAddOpen: () => openSheet(addFriendHtml()),
    copyCode: async (d) => { try { await navigator.clipboard.writeText(String(d.code)); toast($t('Код скопирован')); } catch { toast($t('Скопируй вручную'), true); } },
    giftSend: async (d, el) => { const at = el.getBoundingClientRect(); await api('friends/gift', { id: Number(d.id) }); fx.claimBurst(at, '#ec8fff'); fx.notifyHaptic('success'); toast($t('Подарок отправлен')); await refreshFriends(); },
    giftsClaim: async (d, el) => {
      const at = el.getBoundingClientRect();
      const n = S.friends?.gifts || 1;
      const r = await api('friends/claim-gifts');
      await fx.giftOpen({ count: n, text: `+${fmt(r.iskry)} ${plural(r.iskry, 'искра', 'искры', 'искр')}` });
      claimFx(at, { iskry: r.iskry });
      await refreshFriends();
    },
    likePlayer: async (d) => { await api('like', { id: Number(d.id) }); openPlayer(Number(d.id)); },
    // «Пригласить в гильдию» в карточке игрока (22.11.2026): письмо ему в почту; кнопка меняется на месте
    ppGuildInvite: async (d, el) => {
      const p = S.player;
      if (!p?.invite || p.id !== Number(d.id)) return;
      if (el) el.disabled = true;
      let r;
      try { r = await api('guild/invite', { to: p.id }); } catch {
        // отказ (звали только что из другого окна, места кончились…) — карточку не трогаем, кнопка снова доступна
        if (el?.isConnected) el.disabled = false;
        return;
      }
      p.invite = { can: false, sent: { at: r.sent.at, until: r.sent.until }, just: true };
      const w = el?.closest('.pp-ginv-w');
      if (w) w.outerHTML = guildInviteHtml(p);
      p.invite.just = false;
      fx.notifyHaptic('success');
      toast($t('Приглашение ушло: {0}', p.nick));
    },
    duel: async (d) => { closeSheet(); S.lastDuel = Number(d.id); const b = await api('friends/duel', { id: Number(d.id) }); openBattle(b); },
    duelAgain: async () => { closeSheet(); const b = await api('friends/duel', { id: S.lastDuel }); openBattle(b); },
    // из строки друга (разбор «Друзей», п. 6) окно обмена открывается без карточки игрока — шапке окна нужен сам друг
    tradeOpen: (d) => { const f = S.friends?.friends?.find((x) => x.id === Number(d.id)); if (f && S.player?.id !== f.id) S.player = f; openTrade(Number(d.id), 'epic'); },
    tradeRarity: (d) => openTrade(S.trade.friendId, d.r),
    tradePick: (d) => { S.trade[d.side] = d.id; renderTrade(); },
    tradeSend: async () => {
      const t = S.trade;
      await api('trade/offer', { to: t.friendId, give: t.give, want: t.want });
      closeSheet(); toast(t.o?.via === 'guild' ? $t('Предложение отправлено — ждём ответа участника') : $t('Предложение отправлено — ждём ответа друга'));
    },
    tradeAccept: async (d) => { const r = await api('trade/accept', { id: Number(d.id) }); toast(`${$t('Обмен прошёл: +1 {0}{1}', S.CARDS[r.got].name, r.unlocked ? $t(' — открыта!') : '')}`); await refreshFriends(); },
    tradeDecline: async (d) => { await api('trade/decline', { id: Number(d.id) }); await refreshFriends(); },
    forgeRarity: (d) => { S.forgeRarity = d.r; render(); },
    forgeVerse: (d) => { S.forgeVerse = d.v; render(); },
    forgePick: (d) => forgeAsk(d.id),
    // «Можно сейчас» (п. 9): открыть тянку — окно 2 → 1 на неё; 5 → 1 — окно на этой редкости
    forgeTip: (d) => { S.forgeRarity = d.r; render(); if (d.tk === 'pick') forgeAsk(d.id); else forgeUpAsk(); },
    // сколько раз (п. 8): окно перерисовывается на месте
    forgeN: (d) => { S.forgeN = Number(d.fn) || 1; if (S.fgAsk?.kind === 'up') drawForgeUp(); else drawForgeAsk(); },
    // ×N одним запросом (второй разбор, п. 1): сервер куёт по одной в той же транзакции; встал посередине — сколько
    // успели и почему (stop); итог — одной сценой
    forgeDo: async (d) => {
      const n = Math.max(1, Number(d.fn) || 1);
      closeSheet();
      const r = await api('forge/convert', { id: d.id, n });
      const done = r.done ?? 1;
      if (r.stop) toast(`${$t('Перековано {0} из {1}', done, r.asked)} · ${r.stop}`, true);
      const c = S.CARDS[r.target], used = (r.used || []).reduce((m, x) => m + (x.n || 1), 0);
      await fx.forgeScene({ count: Math.min(used || 2 * done, 12), from: fx.RARITY_COLOR[c.rarity], to: fx.RARITY_COLOR[c.rarity], shard: ICON.shard,
        shardIn: ICON.shardOf(fx.RARITY_COLOR[c.rarity]), shardOut: ICON.shardOf(fx.RARITY_COLOR[c.rarity]), // кристаллы набора (shard-*.webp)
        cardHtml: cardHtml(r.target, { preview: true, noVerse: true, big: true }), title: done > 1 ? `+${done} ${plural(done, 'осколок', 'осколка', 'осколков')}` : $t('+1 осколок'),
        name: esc(c.name), sub: r.unlocked ? $t('Карта открыта!') : '' });
      S.forge = await api('forge'); render();
    },
    forgeUpAsk: () => forgeUpAsk(),
    distillAll: async (d, el) => {
      const r = await api('essence/distill', { all: true });
      fx.claimBurst(el.getBoundingClientRect(), '#ff4a5c');
      toast(`${$t('+{0} эссенции', r.essence)}`);
      S.forge = await api('forge'); render();
    },
    // панель «Лишние осколки» (разбор 19.11.2026): нажатие по тянке — выбрать или снять; «Не трогать» — не продаём
    spareToggle: (d) => {
      const x = spareList().find((y) => y.id === d.id);
      if (!x) return;
      if (x.kept) { toast($t('Помечена «Не трогать» в Перековке — её осколки не продаём')); return; }
      (S.spareSel ||= {})[x.id] = !spareOn(x);
      spareSync();
    },
    // фишка редкости — выбрать или снять всю редкость
    spareGroup: (d) => {
      const g = spareGroups(spareList()).find((y) => y.r === d.r);
      if (!g) return;
      for (const x of g.xs) (S.spareSel ||= {})[x.id] = !g.all;
      spareSync();
    },
    spareHow: () => openSheet(spareHowHtml()),
    // «Продать …» — сначала окно: кто, сколько и за сколько
    spareSell: () => {
      const sel = spareList().filter(spareOn);
      if (sel.length) openSheet(spareAskHtml(sel));
    },
    // продажа — одним запросом: всё или ничего (сбой связи посреди не продаст часть)
    spareSellGo: async (d, el) => {
      const sel = spareList().filter(spareOn);
      if (!sel.length) { closeSheet(); return; }
      const r = await api('card/sell-spare', { ids: sel.map((x) => x.id) });
      const at = (document.querySelector('#fg-spare .fsp-foot') || el).getBoundingClientRect();
      closeSheet();
      S.spareSel = null;
      claimFx(at, { iskry: r.iskry });
      toast(`${$t('Продано лишних осколков: +{0} {1}', fmt(r.iskry), plural(r.iskry, 'искра', 'искры', 'искр'))}`);
      if (S.forge) S.forge = await api('forge');
      render();
    },
    forgeUp: async (d) => {
      const n = Math.max(1, Number(d?.fn) || 1);
      closeSheet();
      const from = S.forgeRarity || 'common', vid = S.forgeVerse || S.roster.verses[0].id;
      const r = await api('forge/upgrade', { rarity: from, verse: vid, n });
      const got = r.got || [], opened = r.opened || [];
      if (r.stop) toast(`${$t('Перековано {0} из {1}', got.length, r.asked)} · ${r.stop}`, true);
      // на сцене — открытая карта, если открылась (иначе «Карта открыта!» стояло бы под другой), нет — последняя выпавшая
      const top = opened[opened.length - 1] || got[got.length - 1], c = S.CARDS[top];
      // кто выпал за все разы: «Хиёри ×2, Ульти»
      const cnt = {};
      got.forEach((id) => { cnt[id] = (cnt[id] || 0) + 1; });
      const who = Object.entries(cnt).map(([id, m]) => `${esc(shortName(S.CARDS[id].name))}${m > 1 ? ` ×${m}` : ''}`).join(', ');
      await fx.forgeScene({ count: Math.min(5 * got.length, 12), from: fx.RARITY_COLOR[from], to: fx.RARITY_COLOR[r.rarity], shard: ICON.shard,
        shardIn: ICON.shardOf(fx.RARITY_COLOR[from]), shardOut: ICON.shardOf(fx.RARITY_COLOR[r.rarity]),
        cardHtml: cardHtml(top, { preview: true, noVerse: true, big: true }),
        title: got.length > 1 ? `+${got.length} ${plural(got.length, 'осколок', 'осколка', 'осколков')} ${label(r.rarity)}` : `${$t('+1 осколок {0}', label(r.rarity))}`,
        name: got.length > 1 ? who : esc(c.name),
        sub: opened.length ? (opened.length > 1 ? $t('Открыто карт: {0}', opened.length) : $t('Карта открыта!')) : esc(r.verse || '') });
      S.forge = await api('forge'); render();
    },
    // п. 5: «не трогать» — отметить тянку (в открытом окне план тут же пересчитывается без неё) или снять отметку
    forgeKeep: async (d) => {
      const on = d.on === '1', c = S.CARDS[d.id];
      S.forge = await api('forge/keep', { id: d.id, on });
      toast(on ? $t('{0}: её осколки не трогаем', c.name) : $t('{0}: снова отдаёт осколки', c.name));
      render();
      if (d.re === 'convert' && S.fgAsk?.kind === 'convert') await forgeAsk(S.fgAsk.id, true);
      else if (d.re === 'up' && S.fgAsk?.kind === 'up') await forgeUpAsk(true);
    },
    seasonOpen: () => openSeason(true),
    // «?» в плашке «После сезона»: правило сброса раскрывается на месте (и сворачивается), окно не перерисовывается
    seasonStartHow: (d, el) => {
      const box = el.closest('.ss-next')?.querySelector('.ss-next-how');
      if (!box) return;
      box.hidden = !box.hidden;
      el.setAttribute('aria-expanded', String(!box.hidden));
      if (!box.hidden) box.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    },
    passClaim: async (d, el) => {
      const at = el.getBoundingClientRect();
      const r = await api('season/claim', { tier: Number(d.t), premium: d.p === '1' });
      claimFx(at, r);
      if (r.picks?.length) toast($t('Карта на выбор — в наградах'));
      render(); await openSeason();
    },
    passOver: async (d, el) => {
      const at = el.getBoundingClientRect();
      const r = await api('season/claim', { over: true });
      claimFx(at, r);
      toast(r.chests > 1 ? `${$t('Сундуков сезона открыто: {0}', r.chests)}` : $t('Сундук сезона открыт'));
      render(); await openSeason();
    },
    passClaimAll: async (d, el) => {
      const at = el.getBoundingClientRect();
      const r = await api('season/claim', { all: true });
      claimFx(at, r);
      toast(`${$t('Получено наград: {0}{1}', r.count, r.picks?.length ? $t(' · карты на выбор — в наградах') : '')}`);
      render(); await openSeason();
    },
    seasonSeen: async () => { closeSheet(); await api('season/report-seen', {}, { silent: true }).catch(() => {}); render(); },
    lbKind: (d) => { if (S.lbKind === d.k) return; S.lbDir = tabDir('lbKind', d.k); S.lbKind = d.k; render(); },
    lbScope: (d) => { if ((S.lbScope || 'trophies') === d.k) return; S.lbScope = d.k; render(); }, // «Трофеи»: Все · Мой остров · Друзья
    // «Похвастаться»: та же картинка для сторис, что и «Поделиться картой», с плашкой «Мне выпала!»
    brag: async (d, el) => {
      const c = S.CARDS[d.id];
      if (shareCard) await shareCard(d.id, el, true);
      else {
        const text = `${$t('Мне выпала {0} ({1}) в UWU! Залетай — по ссылке 10 круток сразу', c.name, label(c.rarity))}`;
        const link = S.me.refLink.startsWith('http') ? S.me.refLink : location.origin;
        if (IN_TG) tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`);
      }
      const r = await api('brag');
      if (r.iskry) toast(`${$t('+{0} {1} за хвастовство', r.iskry, plural(r.iskry, 'искра', 'искры', 'искр'))}`);
      render();
    },
  };

  return { profileTabs, friendsPage, leadersPage, forgePage, spareHtml, seasonPanel, seasonReport, openLeaderboard, openPlayer, guildTag, bragButton, badgeCount, rankPill, handlers };
}
