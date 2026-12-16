import { $t, plural as i18nPlural, locale, lang } from '/i18n.js';
import { createBoard } from '/guild-board.js';
import { createWar } from '/guild-war.js';
import { emoteSrc } from '/cosmetics.js'; // адрес картинки стикера с её версией (26.11.2026)
import { IC_REPLY, IC_COPY, IC_USER, IC_TRASH, IC_CLOSE } from '/world-chat.js'; // значки меню сообщения — как в общем чате (28.11.2026)

// Гильдии, часть «а» (14.11.2026, docs/gildii.md): вкладка «Гильдия» нижнего меню — экран без гильдии (создать, найти,
// свои заявки), страница своей гильдии (шапка с уровнем, заявки, состав, журнал), окна создания и настроек, карточка
// чужой гильдии, действия с участником. Сервер — server/game/guild.js; числа — S.roster.guild (GUILD в config.js).
// Всё общее (состояние, запросы, окна) приходит из app.js через ctx. Вечных анимаций здесь нет.
// Страница гильдии — вкладки: «Чат» (переписка участников, ниже — «чат гильдии»; с части «б» в нём ещё стикеры и вызовы
// на дружеский бой карточками), «Обмен» (часть «б», 15.11.2026: доска обмена — public/guild-board.js), «Участники» и
// «Журнал». С части «г» (15.11.2026, public/guild-war.js) вкладок пять: «Чат», «Битва», «Магазин», «Обмен», «Состав» —
// журнал переехал в конец «Состава». «Магазин» до 17.11.2026 звался «Лавкой» (хозяин игры: «лавка не должна называться»).

// Значок гильдии: форма (символ на щите) и цвет щита из готовых — GUILD.emblem в config.js. С 19.11.2026 — картинки
// (хозяин игры про окно настроек: «в нано банане нарисуй значки»): visuals/emblems/<форма>-<цвет>.webp — восемь щитов
// нарисованы Nano Banana Pro одним листом в рисовке набора значков, остальные цвета — перекраской того же рисунка, чтобы у
// всех цветов был один рисунок (scenes/guild-emblems/make.py, tools/prompts/guild-emblems.md); до этого щит в два тона
// рисовался здесь SVG. Цвета ниже — ещё и для кружков выбора цвета в «Настройках».
const COLORS = {
  pink: ['#ff9ad5', '#e85aa8'], violet: ['#cf9bff', '#9a58e0'], blue: ['#8cc4ff', '#4a86e8'], teal: ['#7fe3d6', '#2fa89c'],
  green: ['#a6e58a', '#59b54a'], gold: ['#ffe07a', '#e0a52a'], orange: ['#ffb877', '#ee7b2e'], red: ['#ff8f9c', '#de4257'],
};
const SHAPE_IDS = ['star', 'heart', 'crown', 'moon', 'flame', 'bolt', 'flower', 'gem'];
const EM_V = 1;
export function emblemSrc(emblem) {
  const [shape, color] = String(emblem || '').split(':');
  return `/visuals/emblems/${SHAPE_IDS.includes(shape) ? shape : 'star'}-${Object.hasOwn(COLORS, color || '') ? color : 'violet'}.webp?v=${EM_V}`;
}
export const emblemHtml = (emblem) => `<img src="${emblemSrc(emblem)}" alt="" width="192" height="192" decoding="async" draggable="false">`;
// значок вкладки нижнего меню — в том же виде, что остальные (NAV_ICONS в app.js)
export const NAV_GUILD = '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvU" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs>'
  + '<path d="M12 2.2l8.3 2.9v6.1c0 5.1-3.5 8.5-8.3 10.6-4.8-2.1-8.3-5.5-8.3-10.6V5.1z" fill="url(#nvU)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round"/>'
  + '<path d="M12 7.2l1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z" fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round"/>'
  + '<path fill="#fff" fill-opacity=".4" d="M5 6l4.2-1.5.4 1.1L6.2 6.9v3.6H5z"/></svg>';

export function createGuild(ctx) {
  const { S, api, render, openSheet, closeSheet, esc, fmt, toast, now, IN_TG, tg, ICON, playerAva, skel, idle, haptic, tradeOpen, cardHtml, watchBattle, giftToast, hsArrows, hsUpdate, fmtLeft, openPlayer } = ctx;
  // стикеры чата — эмоции из боя (app.js: EMO_IDS, emoName, голос — sound.js)
  const { emote, emoteLoad, emoLive, emoLiveLoad, emoIds = () => [], emoName = () => '' } = ctx;
  // наборы эмодзи акций и колода (26.11.2026): в лотке — колода игрока (emoIds — до восьми, вкладка «Эмодзи» в «Коллекции»),
  // показать и озвучить — любые (emoKnown: чужой стикер из набора акции)
  const emoKnown = ctx.emoKnown || emoIds;
  // стикер в ленте — живой, как в бою (ролик и голос в такт — app.js emoLiveImg); без помощника (старый app.js) — только голос
  const stPlay = (img, id) => (emoLive && img ? emoLive(img, id) : emote?.(id));
  const $ = (sel) => document.querySelector(sel);
  const plural = i18nPlural;
  // Настройки гильдий. До загрузки настроек игры (S.roster ещё нет) — undefined, а не сбой: фоновые таймеры модулей
  // гильдии стартуют вместе со страницей. 19.11.2026 у игрока на медленной сети таймер битв гильдий (guild-war.js, раз
  // в 5 с) сработал раньше, чем пришёл ростер: «Cannot read properties of null (reading 'guild')».
  const G = () => S.roster?.guild;
  const trophySm = ICON.trophy.replace('<svg', '<svg width="11" height="11" fill="currentColor"');
  const em = (e, cls = '') => `<i class="ux-g-em ${cls}">${emblemHtml(e)}</i>`;
  // золотой значок — у гильдии уровня GUILD.title.level (10-го): тот же значок с золотой каймой
  const emG = (g, cls = '') => em(g.emblem, `${cls}${G()?.title && g.level >= G().title.level ? ' gold' : ''}`);
  const entryName = (e) => ({ open: $t('открытая'), request: $t('по заявке'), closed: $t('закрытая') }[e] || '');
  const roleName = (r) => ({ leader: $t('Глава'), deputy: $t('Заместитель'), member: $t('Участник') }[r] || '');
  const hoursLeft = (t) => Math.max(1, Math.ceil((t - now()) / 3600e3));
  const seenText = (t) => {
    const d = now() - (t || 0);
    if (d < 5 * 60e3) return $t('в сети');
    if (d < 3600e3) return `${$t('был {0} мин назад', Math.floor(d / 60e3))}`;
    if (d < 86400e3) return `${$t('был {0} ч назад', Math.floor(d / 3600e3))}`;
    const n = Math.floor(d / 86400e3);
    return `${$t('был {0} {1} назад', n, plural(n, 'день', 'дня', 'дней'))}`;
  };
  const ago = (t) => {
    const d = now() - (t || 0);
    if (d < 60e3) return $t('только что');
    if (d < 3600e3) return `${$t('{0} мин назад', Math.floor(d / 60e3))}`;
    if (d < 86400e3) return `${$t('{0} ч назад', Math.floor(d / 3600e3))}`;
    return `${$t('{0} дн. назад', Math.floor(d / 86400e3))}`;
  };
  const metaLine = (g) => [`${$t('ур. {0}', g.level)}`, `${g.count} / ${g.max}`, entryName(g.entry),
    g.minTrophies ? `${$t('от {0}', fmt(g.minTrophies))} ${trophySm}` : ''].filter(Boolean).join(' · ');

  // Данные вкладки: S.guild = { guild, lobby } — своя гильдия целиком или экран без гильдии.
  // quiet — заранее, для соседней страницы листания вкладок (app.js pvData): без перерисовки и без приглашения по ссылке —
  // они ждут, пока игрок откроет вкладку
  async function load(quiet = false) {
    if (S.gBusy) return;
    S.gBusy = true;
    try { S.guild = (await api('guild', {}, quiet ? { silent: true } : undefined)).view; S.gStale = false; pickTab(); } catch {} finally { S.gBusy = false; }
    // заранее начатая загрузка кончилась, когда игрок уже открыл вкладку (её load() вышел сразу: S.gBusy), — перерисовать
    // вкладку, иначе она так и стояла заглушкой загрузки (перекрёстная проверка 08.12.2026)
    if (quiet && S.tab !== 'guild') return;
    if (S.tab === 'guild' && S.guild) render(true);
    inviteCheck();
  }
  // приглашение по ссылке, которое пришло во время обучения, — открываем, когда игрок дошёл до вкладки
  function inviteCheck() {
    const inv = pendingInvite();
    if (inv && S.guild && !S.guild.guild) { pendingInvite(null); openCard(inv).catch(() => {}); }
  }
  const setView = (r) => { if (r?.view) { S.guild = r.view; pickTab(); } if (r?.note) toast(r.note); };

  // Вкладки страницы гильдии: S.gdTab — 'chat' | 'board' | 'members' | 'log'. Чат есть, если сервер прислал его числа
  // (S.roster.guild.chat). Какая открыта первой, решается один раз на гильдию: чат, если в ней есть с кем говорить,
  // иначе участники (там «Пригласить»); дальше — что выбрал игрок.
  // Имена — gdTab, а не gTab: gTab — обработчик и поле вкладок «Баннеры / Стандартный» на странице круток (app.js).
  // Таблица обработчиков и состояние S — одни на всю игру: с 14 по 15.11.2026 вкладки гильдии назывались так же, их
  // обработчик перекрыл обработчик круток, и «Стандартный» не открывался ни у кого (test/handlers.test.js).
  const hasChat = () => !!G()?.chat;
  function pickTab() {
    const g = S.guild?.guild;
    if (!g) { S.gdTabFor = 0; S.gChat = null; board.reset(); return; }
    if (S.gdTabFor === g.id) return;
    S.gdTabFor = g.id;
    board.reset();
    S.gdTab = hasChat() && g.count > 1 ? 'chat' : 'members';
  }
  const tabNow = () => (!S.guild?.guild ? '' : S.gdTab === 'war' && war.on() ? 'war' : S.gdTab === 'shop' && war.on() ? 'shop' : S.gdTab === 'log' && !war.on() ? 'log'
    : S.gdTab === 'chat' && hasChat() ? 'chat' : S.gdTab === 'board' && board.on() ? 'board' : 'members');
  const chatOpen = () => S.tab === 'guild' && tabNow() === 'chat';
  // непрочитанные сообщения: пока чат открыт, их нет
  const unreadN = () => (chatOpen() ? 0 : S.me?.guild?.unread || 0);
  // ---------- раскладка текста ----------
  // 16.11.2026, хозяин игры: «миллион текста и непонятно что… чтобы можно было открыть гильдию и сразу всё понять».
  // На экране остаётся только «что сейчас» и «что нажать»: числа — плитками (facts: крупно значение, под ним два-три
  // слова), состояние — одной строкой. Правила на странице абзацами не пишем: у заголовка раздела стоит «?» (qBtn), по
  // нему — окно со списком (rulesSheet): слева слово-ответ на «про что», справа одна фраза. Те же части берут вкладки
  // «Обмен» (guild-board.js) и «Битва» с «Магазином» (guild-war.js) — приходят к ним через own.
  const facts = (list, cls = '') => `<div class="ux-g-facts${cls ? ` ${cls}` : ''}" data-n="${list.length}">${list.map(([b, s, c]) => `<div${c ? ` class="${c}"` : ''}><b>${b}</b><small>${s}</small></div>`).join('')}</div>`;
  // класс не ux-g-rules: так звались кнопки «Правила» прежнего режима дружеского боя (их стили ещё в skin.css)
  const rules = (rows) => `<div class="ux-g-kv">${rows.filter(Boolean).map(([k, v]) => `<div><b>${k}</b><span>${v}</span></div>`).join('')}</div>`;
  const qBtn = (act) => `<button class="ux-g-q" data-a="${act}" aria-label="${$t('Как это работает')}">?</button>`;
  const rulesSheet = (title, rows, extra = '') => openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${title}</h2>${rules(rows)}${extra}`);
  const text = { facts, rules, qBtn, rulesSheet };
  // часть «б» (public/guild-board.js): вкладка «Обмен» и вызовы на дружеский бой — карточками в этом чате
  const board = createBoard(ctx, { G, text, seenText: (t) => seenText(t), onBoard: () => S.tab === 'guild' && tabNow() === 'board', chatOn: () => chatOpen(), chatPoll: () => poll(),
    myOpenDuel: () => !!S.gChat?.msgs.some((m) => m.duel?.s === 'open' && m.duel.mine), online: () => onlineMembers() });
  // часть «г» (public/guild-war.js): вкладки «Битва» (битва гильдий) и «Магазин» (жетоны, сундук недели, вещи за жетоны)
  const war = createWar(ctx, { G, text, tabNow: () => tabNow(), em: (e, cls) => em(e, cls), emblemSrc });
  function pendingInvite(v) {
    try {
      if (v === undefined) return Number(localStorage.getItem('uwuGuildInvite')) || 0;
      if (v) localStorage.setItem('uwuGuildInvite', String(v)); else localStorage.removeItem('uwuGuildInvite');
    } catch {}
    return 0;
  }

  // ---------- строки списков ----------
  // right — кнопка справа (своя заявка): рядом с ней подпись короче, иначе она обрезается на узком экране
  const guildRow = (g, right = '') => `<div class="ux-g-row" data-a="gOpen" data-id="${g.id}">${emG(g)}
    <div class="grow"><div class="ux-g-nm">${esc(g.name)}</div><div class="small muted">${right ? `${$t('ур. {0}', g.level)} · ${g.count} / ${g.max}` : metaLine(g)}</div></div>${right}</div>`;
  const roleChip = (r) => (r === 'leader' ? `<i class="ux-g-role lead">${$t('Глава')}</i>` : r === 'deputy' ? `<i class="ux-g-role">${$t('Зам')}</i>` : '');
  const memberRow = (p, act) => {
    const on = now() - (p.lastSeen || 0) < 5 * 60e3;
    return `<div class="ux-g-m" data-a="${act}" data-id="${p.id}">
      <div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}</div>
      <div class="grow"><div class="ux-g-nick"><span class="${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</span>${roleChip(p.role)}</div>
        <div class="small muted">${fmt(p.trophies)} ${trophySm} · ${$t('вклад +{0}', fmt(p.wxp || 0))}</div></div>
      <small class="ux-g-seen ${on ? 'on' : ''}">${seenText(p.lastSeen)}</small></div>`;
  };

  // ---------- экран без гильдии ----------
  // Разбор 19.11.2026 (хозяин игры: «оцени эту страницу как дизайнер» → «Все пункты»). Главное для игрока без гильдии —
  // вступить, поэтому сверху вниз: нарисованная шапка «Площадь гильдий» (visuals/guild-plaza.webp, Nano Banana Pro) с
  // заголовком, «что внутри» значками (не плитками в рамке — они выглядели кнопками) и «?» (обучение гильдий заново; раньше
  // широкой кнопкой в самом низу); одна строка статуса, если что-то мешает (пауза после выхода — с обратным отсчётом, уровень);
  // свои заявки; друзья в гильдиях; «Подходит тебе» — одна гильдия крупно; «Куда вступить» — строки с тем, по чему выбирают
  // (места полоской, кто заходит, счёт битв, порог трофеев «подходишь / нужно», друзья, запрет на возврат), и кнопкой прямо в
  // строке: вступить — в два нажатия (первое спрашивает «Вступить?»: выход потом — пауза на сутки); поиск — лупой в заголовке,
  // ищет при наборе; в самом низу — «Своя гильдия»: можно — кнопка с ценой, нельзя — строка с замком и причиной.
  // data-tut — куда показывает обучение гильдий (tutorial.js): шапка .ux-g-hero, список g-join, «Своя гильдия» g-own.
  const SEARCH_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>';
  const lobbyWait = (L) => (L?.wait && L.wait > now() ? L.wait : 0);
  const waitShort = (ms) => (ms >= 3600e3 ? $t('через {0} ч', Math.ceil(ms / 3600e3)) : $t('через {0} мин', Math.max(1, Math.ceil(ms / 60e3))));
  // кнопка строки: что мешает именно сейчас — на самой кнопке (пауза, уровень) или строкой под ней (возврат, порог, места)
  function joinState(g, L) {
    const cfg = G(), wait = lobbyWait(L), act = g.entry === 'request' ? $t('Заявка') : $t('Вступить');
    if ((L?.requests || []).some((r) => r.id === g.id)) return { off: true, label: $t('Заявка ✓') };
    if (wait) return { off: true, label: waitShort(wait - now()), until: wait };
    if ((S.me?.level || 0) < cfg.joinLevel) return { off: true, label: $t('с {0} ур.', cfg.joinLevel) };
    if (g.entry === 'closed') return { off: true, label: $t('Закрыта') };
    if (g.count >= g.max) return { off: true, label: $t('Мест нет') };
    if (g.back > now() || (g.minTrophies || 0) > (S.me?.trophies || 0)) return { off: true, label: act };
    return { off: false, label: act };
  }
  const joinBtn = (g, L, big) => {
    const st = joinState(g, L);
    return `<button class="btn ${st.off ? '' : 'primary'} ux-gl-join${big ? ' big' : ''}" data-a="gJoinRow" data-id="${g.id}" data-e="${esc(g.entry)}"${st.off ? ' disabled' : ''}${st.until ? ` data-gl-until="${st.until}" data-gl-fmt="short"` : ''}>${st.label}</button>`;
  };
  // фишки строки: места полоской, кто заходит, счёт битв, порог трофеев, друзья
  function rowChips(g) {
    const my = S.me?.trophies || 0, w = g.wr || {}, wars = (w.w || 0) + (w.l || 0) + (w.d || 0);
    const out = [`<span class="ux-gl-fill" title="${$t('места')}"><i style="--p:${Math.round(100 * Math.min(1, g.count / g.max))}%"></i><b>${g.count}/${g.max}</b></span>`];
    if (g.on) out.push(`<span class="ux-gl-on">${$t('{0} в сети', g.on)}</span>`);
    else if (g.act) out.push(`<span>${$t('{0} {1} за сутки', g.act, plural(g.act, 'заходил', 'заходили', 'заходили'))}</span>`);
    if (wars) out.push(`<span>${ICG('swords')}${$t('побед {0} из {1}', w.w || 0, wars)}</span>`); // «15–11» читалось счётом битвы
    if (g.minTrophies) out.push(my >= g.minTrophies ? `<span class="ok">${ICG('trophy')}${$t('от {0} · подходишь', fmt(g.minTrophies))}</span>` : `<span class="no">${ICG('trophy')}${$t('нужно {0}', fmt(g.minTrophies))}</span>`);
    if (g.fr?.length) out.push(`<span class="fr">${ICG('friends')}${esc(g.fr.join(', '))}${g.frN > g.fr.length ? ` +${g.frN - g.fr.length}` : ''}</span>`);
    return `<div class="ux-gl-chips">${out.join('')}</div>`;
  }
  const backLine = (g) => (g.back > now() ? `<div class="ux-gl-why">${$t('Гильдия начала битву без тебя — вернуться можно через {0}', fmtLeft(g.back - now()))}</div>` : '');
  const lobbyRow = (g, L) => `<div class="ux-gl-row" data-a="gOpen" data-id="${g.id}">
      <div class="ux-gl-top">${emG(g)}<span class="grow"><b class="ux-g-nm">${esc(g.name)}</b><small>${$t('ур. {0}', g.level)} · ${entryName(g.entry)}</small></span>${joinBtn(g, L)}</div>
      ${rowChips(g)}${backLine(g)}</div>`;
  // «Подходит тебе»: куда можно вступить прямо сейчас (не закрыта, есть места, порог по силам, без запрета на возврат, заявки
  // ещё нет); выше — открытая, потом где больше в сети и заходят за сутки, потом уровень. Пауза или уровень мешают всем —
  // карточку всё равно показываем (куда вступить потом), кнопка в ней погашена
  function pickRec(L) {
    const my = S.me?.trophies || 0, req = new Set((L.requests || []).map((r) => r.id));
    const ok = (L.list || []).filter((g) => g.entry !== 'closed' && g.count < g.max && (g.minTrophies || 0) <= my && !(g.back > now()) && !req.has(g.id));
    ok.sort((a, b) => (a.entry === 'open' ? 0 : 1) - (b.entry === 'open' ? 0 : 1) || (b.on || 0) - (a.on || 0) || (b.act || 0) - (a.act || 0) || b.level - a.level || b.count - a.count);
    return ok[0] || null;
  }
  const recHtml = (g, L) => `<div class="panel ux-gl-rec"><h3>${$t('Подходит тебе')}</h3>
      <div class="ux-gl-rcard" data-a="gOpen" data-id="${g.id}">${emG(g, 'xl')}<span class="grow"><b>${esc(g.name)}</b><small>${$t('ур. {0}', g.level)} · ${entryName(g.entry)}</small>${g.raw ? `<q>${esc(g.raw)}</q>` : ''}</span></div>
      ${rowChips(g)}${joinBtn(g, L, true)}</div>`;
  // строки списка (и после поиска при наборе — тот же кусок без перерисовки экрана: поле поиска не теряет курсор)
  function listBody(L) {
    const found = S.gFound, rec = found ? null : pickRec(L);
    const list = (found || L.list || []).filter((g) => !rec || g.id !== rec.id);
    if (list.length) return `<div class="ux-gl-list">${list.map((g) => lobbyRow(g, L)).join('')}</div>`;
    if (rec) return `<p class="ux-gl-none">${$t('Других гильдий пока нет — можно найти по названию.')}</p>`;
    return `<div class="eg2 sm"><img src="/visuals/empty/friends.webp" alt="" width="512" height="512" loading="lazy" decoding="async">
      <div class="eg2-txt"><b>${found ? $t('Ничего не нашлось') : $t('Гильдий пока нет')}</b><p>${found ? $t('Проверь название или посмотри весь список.') : $t('Создай первую и позови друзей.')}</p></div></div>`;
  }
  const listHead = () => (S.gFound ? `${$t('Найдено')} <small><a data-a="gSearchClear">${$t('показать все')}</a></small>` : $t('Куда вступить'));
  function lobbyHtml(L) {
    const m = S.me, cfg = G();
    const wait = lobbyWait(L);
    const canCreate = !wait && m.level >= cfg.createLevel;
    const rec = S.gFound ? null : pickRec(L);
    const has = [
      hasChat() && ['chat', $t('Чат'), board.inChat() ? $t('и дружеские бои') : $t('своей гильдии')],
      war.on() && ['swords', $t('Битвы'), $t('гильдия на гильдию')],
      war.on() && ['gtoken', $t('Магазин'), $t('вещи для тянок')],
      board.on() && ['trade', $t('Обмен'), $t('осколки 1 к 1')],
    ].filter(Boolean).slice(0, 3);
    const stop = wait ? `<div class="ux-gl-stop">${ICG('clock')}<span><b>${$t('Пауза после выхода')}</b><small>${$t('вступить и создать гильдию — через')} <em data-gl-until="${wait}">${fmtLeft(wait - now())}</em></small></span></div>`
      : m.level < cfg.joinLevel ? `<div class="ux-gl-stop">${ICG('level')}<span><b>${$t('Вступить — с {0}-го уровня', cfg.joinLevel)}</b><small>${$t('у тебя {0}-й: уровень растёт за бои и задания', m.level)}</small></span></div>` : '';
    const friends = (L.friends || []).length ? `<div class="panel ux-gl-fr"><h3>${$t('Друзья в гильдиях')}</h3><div class="ux-gl-frs">${L.friends.map((f) => `<button class="ux-gl-fchip" data-a="gOpen" data-id="${f.gid}">${em(f.emblem)}<span><b>${esc(f.nick)}</b><small>${esc(f.gname)}</small></span></button>`).join('')}</div></div>` : '';
    const find = S.gFind || S.gFound ? `<div class="ux-gl-search">${SEARCH_IC}<input class="field" id="gq" maxlength="16" autocomplete="off" placeholder="${$t('Название гильдии')}" value="${esc(S.gq || '')}"></div>` : '';
    return `
      <div class="panel ux-g-hero ux-gl-hero">
        <div class="ux-gl-art"><img src="/visuals/guild-plaza.webp?v=1" alt="" width="1280" height="640" decoding="async">
          <span class="ux-gl-ttl"><b>${$t('Гильдии')}</b><small>${$t('Команда до {0} игроков', cfg.max)}</small></span>
          ${ctx.guildTour ? `<div class="ux-gm-tools"><button class="ux-gm-tool q" data-a="gHow" aria-label="${$t('Как устроена гильдия')}">?</button></div>` : ''}</div>
        ${has.length ? `<div class="ux-gl-has">${has.map(([ic, t, s]) => `<div>${ICG(ic)}<span><b>${t}</b><small>${s}</small></span></div>`).join('')}</div>` : ''}
      </div>
      ${stop}
      ${L.requests.length ? `<div class="panel"><h3>${$t('Твои заявки')} <small>${L.requests.length} / ${cfg.requestsMax}</small></h3>
        ${L.requests.map((g) => guildRow(g, `<button class="btn" data-a="gCancel" data-id="${g.id}">${$t('Отозвать')}</button>`)).join('')}</div>` : ''}
      ${friends}
      ${rec ? recHtml(rec, L) : ''}
      <div class="panel ux-gl-lp" data-tut="g-join">
        <h3 class="ux-gl-lh"><span id="g-list-h">${listHead()}</span><button class="ux-gl-find${S.gFind || S.gFound ? ' on' : ''}" data-a="gFind" aria-label="${$t('Найти гильдию')}">${SEARCH_IC}</button></h3>
        ${find}
        <div id="g-lobby-list">${listBody(L)}</div>
      </div>
      <div class="panel ux-gl-own" data-tut="g-own"><h3>${$t('Своя гильдия')}</h3>
        ${canCreate ? `<p class="ux-gl-p">${$t('Своё название, значок и правила вступления, друзей — по ссылке.')}</p>
          <button class="btn block ux-g-new" data-a="gCreate"><span>${$t('Создать гильдию')}</span><small>${fmt(cfg.createCost)} ${ICON.sparkN(cfg.createCost)}</small></button>`
          : `<div class="ux-gl-lock">${ICG('lock')}<span><b>${wait ? $t('Создать — через {0}', fmtLeft(wait - now())) : $t('С {0}-го уровня', cfg.createLevel)}</b><small>${wait ? $t('пауза после выхода из гильдии') : $t('у тебя {0}-й · стоит {1} искр', m.level, fmt(cfg.createCost))}</small></span></div>`}
      </div>`;
  }
  // поиск при наборе: через 0,3 с после последней буквы — запрос и замена только строк списка
  let gqTimer = 0;
  async function searchNow() {
    clearTimeout(gqTimer);
    const q = ($('#gq')?.value || '').trim();
    S.gq = q;
    const L = S.guild?.lobby;
    try { S.gFound = q ? (await api('guild/list', { q })).list : null; } catch { return; }
    const box = $('#g-lobby-list'), h = $('#g-list-h');
    if (!L || !box) return refresh();
    if (($('#gq')?.value || '').trim() !== q) return; // пока ждали ответ, набрали ещё — придёт следующий
    box.innerHTML = listBody(L);
    if (h) h.innerHTML = listHead();
    const rp = $('.ux-gl-rec');
    if (rp) rp.hidden = !!S.gFound; // пока ищут — «Подходит тебе» не дублирует найденное
  }
  // обратный отсчёт паузы после выхода: текст раз в 30 с, пока экран на месте; кончилась — экран заново (кнопки зажглись)
  let glTimer = 0;
  function glTick() {
    const els = document.querySelectorAll('[data-gl-until]');
    if (!els.length) { clearInterval(glTimer); glTimer = 0; return; }
    for (const el of els) {
      const left = Number(el.dataset.glUntil) - now();
      if (left <= 0) { clearInterval(glTimer); glTimer = 0; refresh(); return; }
      el.textContent = el.dataset.glFmt === 'short' ? waitShort(left) : fmtLeft(left);
    }
  }
  const glArm = () => { if (!glTimer && document.querySelector('[data-gl-until]')) glTimer = setInterval(glTick, 30e3); };
  // «Вступить?» — второе нажатие; через 3,5 с кнопка возвращается сама
  const unask = (b) => { clearTimeout(b._t); b.classList.remove('ask'); if (b.dataset.lbl) b.innerHTML = b.dataset.lbl; };
  // «Как устроена гильдия» (gHow) — обучение гильдий заново (tutorial.js): «?» в шапке экрана без гильдии и в шапке «Состава»

  // ---------- своя гильдия ----------
  // Шапка «Состава» (разбор 19.11.2026, п. 1, 2, 14): зал гильдии — нарисованный (visuals/guild-hall.webp, Nano Banana Pro)
  // или своя картинка / гифка гильдии (game/guild-art.js; ставят глава и заместители в «Настройках», видят только участники);
  // на ней значок с медальоном уровня, имя, кто вступает, описание; полоса уровня — кнопка в «Уровни» с наградой следующего;
  // справа сверху — шестерёнка «Настройки» (глава и заместители) и «?» — обход гильдии (раньше кнопкой в самом низу)
  const ICG = (n) => `<img src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" draggable="false" decoding="async">`;
  const ROLE_RANK = { leader: 0, deputy: 1, member: 2 };
  const isOn = (p) => now() - (p.lastSeen || 0) < 5 * 60e3;
  const EXIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h9"/></svg>';
  function headHtml(g) {
    const top = g.xpNext === null;
    const p = top ? 1 : Math.max(0, Math.min(1, (g.xp - g.xpFrom) / (g.xpNext - g.xpFrom)));
    const next = top ? null : (G().perks || []).find((x) => x.level === g.level + 1);
    const art = g.art ? `<img class="ux-gm-art${g.art.gif ? ' gif' : ''}" src="${esc(g.art.url)}" alt="" decoding="async">` : '';
    return `<div class="panel ux-gm-head${g.art ? ' own' : ''}">${art}
      <div class="ux-gm-tools">${g.role !== 'member' ? `<button class="ux-gm-tool" data-a="gSettings" aria-label="${$t('Настройки')}">${ICG('gear')}</button>` : ''}${ctx.guildTour ? `<button class="ux-gm-tool q" data-a="gHow" aria-label="${$t('Как устроена гильдия')}">?</button>` : ''}</div>
      <div class="ux-gm-id"><button class="ux-g-crest ux-gm-crest" data-a="gLevels" aria-label="${$t('Уровень {0}', g.level)}">${emG(g, 'xl')}<b class="ux-g-lv"><span>${g.level}</span></b></button>
        <div class="grow"><div class="ux-gm-name">${esc(g.name)}</div><div class="ux-gm-meta">${g.count} / ${g.max} · ${entryName(g.entry)}${g.minTrophies ? ` · ${$t('от {0}', fmt(g.minTrophies))} ${trophySm}` : ''}</div></div></div>
      ${g.about ? `<p class="ux-gm-about">${esc(g.about)}</p>` : ''}
      <button class="ux-gm-lvl" data-a="gLevels"><span class="ux-gm-bar"><i style="transform:scaleX(${p.toFixed(3)})"></i></span>
        <span class="ux-gm-next"><b>${top ? $t('Максимальный уровень') : `${$t('{0} ур.:', g.level + 1)} ${esc(next?.text || '')}`}</b>${top ? '' : `<small>${fmt(g.xp)} / ${fmt(g.xpNext)}</small>`}</span><i class="ux-gm-chev" aria-hidden="true">›</i></button>
    </div>`;
  }
  const LOG = {
    week: (e) => `${$t('Итоги недели: {0} очков', fmt(e.pts || 0))} · ${e.tier ? $t('сундук {0}-й ступени', e.tier) : $t('без сундука')}${e.mvp ? ` · ${$t('лучший — {0} (+{1})', esc(e.mvp), fmt(e.mvpPts || 0))}` : ''}`,
    art: (e) => (e.off ? `${$t('Своя шапка гильдии убрана: {0}', esc(e.who))}` : `${$t('Новая шапка гильдии: {0}', esc(e.who))}`),
    create: (e) => `${$t('Гильдия создана: {0}', esc(e.who))}`,
    // по приглашению письмом (22.11.2026): by — ник позвавшего (у старых записей и вступивших сами его нет)
    join: (e) => (e.by ? `${$t('Вступление: {0} · по приглашению {1}', esc(e.who), esc(e.by))}` : `${$t('Вступление: {0}', esc(e.who))}`),
    leave: (e) => `${$t('Выход: {0}', esc(e.who))}`,
    kick: (e) => `${$t('Исключение: {0} · решение {1}', esc(e.who), esc(e.by || ''))}`,
    up: (e) => `${$t('Новый заместитель: {0}', esc(e.who))}`,
    down: (e) => `${$t('Больше не заместитель: {0}', esc(e.who))}`,
    leader: (e) => (e.auto ? `${$t('Новый глава: {0} · прежний давно не заходил', esc(e.who))}` : `${$t('Новый глава: {0}', esc(e.who))}`),
    level: (e) => `${$t('Гильдия достигла уровня {0}', e.v)}`,
    name: (e) => `${$t('Новое название: {0}', esc(e.v || ''))}`,
    warStart: (e) => `${$t('Битва началась: соперник — «{0}»', esc(e.vs || ''))}`,
    // 19.11.2026 (разбор чата): заглушка в чате (и в журнал, и строкой в ленту) и «сундук недели готов» (только в ленту)
    mute: (e) => `${$t('Заглушка в чате: {0} · {1} ч · решение {2}', esc(e.who), e.h, esc(e.by || ''))}`,
    unmute: (e) => `${$t('Заглушка снята: {0} · решение {1}', esc(e.who), esc(e.by || ''))}`,
    chest: () => $t('Сундук прошлой недели готов — забери свой в «Магазине»'),
    // подарок вещи из магазина гильдии (19.11.2026) — только строкой в ленте
    gift: (e) => `${$t('{0} дарит {1}: {2}', esc(e.who || ''), esc(e.to || ''), esc(ctx.itemLabel ? ctx.itemLabel(e.kind, e.q) : ''))}`,
    // «Напомнить» на вкладке «Битва» (19.11.2026) — только строкой в ленте, в журнал не идёт
    warRemind: (e) => `${$t('Напоминание о битве от {0} · не атаковали: {1} · атак осталось: {2}', esc(e.who || ''), e.n, e.left)}`,
    war: (e) => `${e.r === 'win' ? $t('Победа над гильдией «{0}»', esc(e.vs || '')) : e.r === 'loss' ? $t('Поражение от гильдии «{0}»', esc(e.vs || '')) : $t('Ничья с гильдией «{0}»', esc(e.vs || ''))} · ${e.a} : ${e.b}`,
  };
  // Числа на вкладках — метками: розовая — непрочитанное в чате, сиреневая — заявки, которые ждут решения
  // («Участники · 2» читалось как число участников).
  const tabBadge = (n, id, hot) => `<i class="ux-g-tn${hot ? ' hot' : ''}"${id ? ` id="${id}"` : ''}${n ? '' : ' hidden'}>${n ? (n > 99 ? '99+' : n) : ''}</i>`;
  // метка вкладки «Чат»: число непрочитанных; упомянули игрока (@ник, 19.11.2026) — «@» вместо числа
  const mentionN = () => (chatOpen() ? 0 : S.me?.guild?.mention || 0);
  const chatBadge = () => { const n = unreadN(), at = mentionN(); return `<i class="ux-g-tn hot${at ? ' at' : ''}" id="g-tab-n"${n || at ? '' : ' hidden'}>${at ? '@' : n ? (n > 99 ? '99+' : n) : ''}</i>`; };
  function tabsHtml(g) {
    const t = tabNow(), n = unreadN(), rq = g.requests.length;
    const b = (k, label) => `<button class="${t === k ? 'on' : ''}" data-a="gdTab" data-t="${k}">${label}</button>`;
    // «новые вещи» (19.11.2026): витрина обновилась в понедельник — точка, пока магазин не открыт; открыт — неделя отмечена
    const shopDot = () => { if (t === 'shop') { if (!S.pv) war.markShop?.(); return ''; } return war.shopNew?.() ? `<i class="tab-dot" id="g-tab-sn" role="img" aria-label="${$t('новые вещи')}"></i>` : ''; };
    // часть «г»: пять вкладок — «Чат», «Битва», «Магазин», «Обмен», «Состав» (журнал — в конце «Состава»); на вкладках
    // «Битва» и «Магазин» — метки: сколько атак осталось (или ждёт награда) и ждёт ли сундук недели
    if (war.on()) {
      // «Состав» короче «Участников» и влезает пятой вкладкой; по-английски «Состав» — это Lineup (состав команды),
      // а здесь участники гильдии — Members
      return `<div class="tabs" data-n="5">${hasChat() ? b('chat', `${$t('Чат')}${chatBadge()}`) : ''}${b('war', `${$t('Битва')}${tabBadge(war.warN(), 'g-tab-w', true)}`)}${b('shop', `${$t('Магазин')}${tabBadge(war.shopN(), 'g-tab-s', true)}${shopDot()}`)}${board.on() ? b('board', $t('Обмен')) : ''}${b('members', `${lang() === 'en' ? $t('Участники') : $t('Состав')}${tabBadge(rq, 'g-tab-r', false)}`)}</div>`;
    }
    // четыре вкладки на узком экране не помещаются с обычным кеглем — ряд помечен data-n="4" (skin.css); второй класс
    // ряду давать нельзя: вкладки раздела — это .tabs без второго класса
    return `<div class="tabs"${board.on() ? ' data-n="4"' : ''}>${hasChat() ? b('chat', `${$t('Чат')}${chatBadge()}`) : ''}${board.on() ? b('board', $t('Обмен')) : ''}${b('members', `${$t('Участники')}${tabBadge(rq, 'g-tab-r', false)}`)}${b('log', $t('Журнал'))}</div>`;
  }
  // косой штрих перед строкой журнала — по виду события: уровень и создание — золотой, пришёл — мятный, ушёл — розовый
  const LOG_KIND = { week: 'star', art: 'in', create: 'star', level: 'star', join: 'in', leave: 'out', kick: 'out', war: 'star', warStart: 'in', mute: 'out', unmute: 'in', chest: 'star', warRemind: 'in', gift: 'star' };
  // Журнал (разбор 19.11.2026, п. 7): значок по виду события, начало битвы и её итог — одной строкой (итог уже говорит, с кем
  // и как), разбивка по дням; видно последние 5, остальное — «Показать все» (S.gLogAll)
  const LOG_IC = { week: 'chest', create: 'star-gold', level: 'level', join: 'friend-add', up: 'guard', down: 'guard', leader: 'crown-tiara', name: 'note',
    warStart: 'swords', war: 'swords', mute: 'mute', unmute: 'chat', art: 'note' };
  function logRows(g) {
    const out = [], ended = new Set(); // новые сверху (по времени события): итог битвы стоит выше её начала
    for (const e of [...(g.log || [])].sort((x, y) => (y.at || 0) - (x.at || 0))) {
      if (e.t === 'war') { ended.add(e.vs); out.push(e); continue; }
      if (e.t === 'warStart' && ended.has(e.vs)) { ended.delete(e.vs); continue; }
      out.push(e);
    }
    return out;
  }
  const logDay = (t) => {
    const a = new Date(now()), b = new Date(t);
    const d = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 864e5);
    return d <= 0 ? $t('Сегодня') : d === 1 ? $t('Вчера') : b.toLocaleDateString(lang() === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long' });
  };
  function logHtml(g) {
    const rows = logRows(g), all = !!S.gLogAll;
    let day = '';
    const items = (all ? rows : rows.slice(0, 5)).map((e) => {
      const dl = logDay(e.at), head = dl !== day ? `<div class="ux-gm-day">${dl}</div>` : '';
      day = dl;
      // вступил по приглашению письмом — значок почты (22.11.2026)
      const ic = e.t === 'leave' || e.t === 'kick' ? `<i class="ux-gm-lic out">${EXIT}</i>` : `<i class="ux-gm-lic ${LOG_KIND[e.t] || ''}">${ICG(e.t === 'join' && e.by ? 'mail' : LOG_IC[e.t] || 'scroll')}</i>`;
      return `${head}<div class="ux-gm-log">${ic}<span>${(LOG[e.t] || (() => ''))(e)}</span><small>${timeOf(e.at)}</small></div>`;
    }).join('');
    return `<div class="panel ux-gm-journal"><h3>${$t('Журнал')}</h3>${rows.length ? items : `<div class="small muted">${$t('Событий пока нет.')}</div>`}
      ${rows.length > 5 ? `<button class="ux-gm-more" data-a="gLogAll" aria-expanded="${all}">${all ? $t('Свернуть') : $t('Показать все · {0}', rows.length)}</button>` : ''}</div>`;
  }
  // Участник в «Составе» (п. 3, 4): место по вкладу недели (первые трое — медали), точка «в сети» на аватарке, под ником —
  // когда заходил и трофеи; справа вклад недели числом и полоской до порога сундука; не заходил activeDays дней — «не в
  // составе битвы» (сервер берёт в битву только заходивших). Вся строка — кнопка в карточку участника
  function rosterRow(p, rank, need, warDays) {
    const on = isOn(p), me = p.id === S.me?.id, wx = p.wxp || 0, ok = need && wx >= need;
    const idle = warDays && now() - (p.lastSeen || 0) > warDays * 86400e3;
    const rk = rank <= 3 && wx > 0 ? `<img class="ux-gm-medal" src="/visuals/icons/place-${rank}.webp?v=2" alt="${rank}" width="160" height="160">` : `<b>${rank}</b>`;
    return `<button class="ux-gm-m${me ? ' me' : ''}${idle ? ' idle' : ''}" data-a="gMember" data-id="${p.id}">
      <span class="ux-gm-rk">${rk}</span>
      <span class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}<i class="ux-gm-dot${on ? ' on' : ''}" aria-hidden="true"></i></span>
      <span class="grow"><span class="ux-gm-nick"><b class="${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</b>${roleChip(p.role)}</span>
        <small class="ux-gm-sub${on ? ' on' : ''}">${seenText(p.lastSeen)} · ${fmt(p.trophies)} ${trophySm}</small>
        ${idle ? `<small class="ux-gm-idle">${$t('не в составе битвы: не заходил {0} дн.', warDays)}</small>` : ''}</span>
      <span class="ux-gm-wk${ok ? ' ok' : ''}"><b>${fmt(wx)}</b><span class="ux-gm-wbar"><i style="transform:scaleX(${need ? Math.min(1, wx / need).toFixed(3) : 0})"></i></span>${need ? `<small>${ok ? '✓' : $t('из {0}', need)}</small>` : ''}</span></button>`;
  }
  // Итоги прошлой недели (19.11.2026, «Состав», вторая пачка): всю следующую неделю, пока не скрыли «×» (localStorage
  // uwuGWeek:<гильдия> — неделя); очки и ступень сундука, битвы недели, трое лучших с медалями, кто больше всех принёс в битвах
  const weekHidKey = (g) => `uwuGWeek:${g.id}`;
  const weekHidden = (g) => { try { return localStorage.getItem(weekHidKey(g)) === g.summary?.week; } catch { return false; } };
  function weekHtml(g) {
    const W = g.summary;
    if (!W || weekHidden(g)) return '';
    const wars = W.wars.w + W.wars.l + W.wars.d;
    return `<div class="panel ux-gm-week"><button class="ux-gm-wx" data-a="gWeekHide" aria-label="${$t('Скрыть')}">${ICON.close}</button>
      <h3>${$t('Итоги недели')}</h3>
      <div class="ux-gm-wtiles"><div><i>${ICG('chest')}</i><b>${fmt(W.pts)}</b><small>${W.tier ? $t('очков · сундук {0}-й ступени', W.tier) : $t('очков · до сундука не дотянули')}</small></div>
        ${wars ? `<div><i>${ICG('swords')}</i><b>${W.wars.w} – ${W.wars.l}${W.wars.d ? ` – ${W.wars.d}` : ''}</b><small>${$t('битвы: победы – поражения')}</small></div>` : ''}</div>
      ${W.top.length ? `<div class="ux-gm-wtop">${W.top.map((p, i) => `<div><img src="/visuals/icons/place-${i + 1}.webp?v=1" alt="${i + 1}" width="160" height="160"><span class="ava">${playerAva(p)}</span><b>${esc(p.nick)}</b><em>+${fmt(p.pts)}</em></div>`).join('')}</div>` : ''}
      ${W.warBest ? `<p class="ux-gm-wbest">${ICG('crown-tiara')}<span>${$t('Лучший в битвах — {0}', `<b>${esc(W.warBest.nick)}</b>`)} · ${$t('{0} очков', fmt(W.warBest.pts))}</span></p>` : ''}</div>`;
  }
  // Летопись гильдии (19.11.2026): когда основана, битвы (победы из сыгранных, серия), лучшая неделя, больше всего
  // участников, опыт всего — плитками в конце «Состава»
  function chronHtml(g) {
    const C = g.chron;
    if (!C) return '';
    const day0 = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    const days = Math.max(0, Math.round((day0(now()) - day0(C.createdAt)) / 864e5)); // по календарю: вчерашняя дата — «1 дн. назад»
    const date = new Date(C.createdAt).toLocaleDateString(lang() === 'en' ? 'en-US' : 'ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    const all = C.wars.w + C.wars.l + C.wars.d;
    const sn = C.streak?.r === 'win' ? C.streak.n : 0; // серия — только победная: «5 поражений подряд» в летописи ни к чему
    const st = sn >= 2 ? `${$t('битв выиграно')} · ${$t('подряд:')} ${sn}` : '';
    const tiles = [[ICG('calendar'), date, days ? $t('основана · {0} дн. назад', days) : $t('основана сегодня')],
      war.on() && [ICG('swords'), all ? $t('{0} из {1}', C.wars.w, all) : '—', st || $t('битв выиграно')],
      [ICG('star-gold'), fmt(C.best), $t('очков — лучшая неделя')], [ICG('friends'), `${C.maxN}`, $t('больше всего участников')], [ICG('level'), fmt(C.xp), $t('опыта всего')]].filter(Boolean);
    return `<div class="panel ux-gm-chron"><h3>${$t('Летопись')}</h3><div class="ux-gm-ctiles">${tiles.map(([ic, b, s]) => `<div><i>${ic}</i><span><b>${b}</b><small>${s}</small></span></div>`).join('')}</div></div>`;
  }
  // Страница «Состава» (разбор 19.11.2026): шапка, «Пригласить в гильдию» (окно приглашения), заявки (п. 10), участники (п. 3,
  // 4) с «В сети N из M», журнал (п. 7), выход — тихой строкой в самом низу (п. 6)
  function membersHtml(g) {
    const cfg = G(), need = cfg.chest?.minPoints || 0, warDays = war.on() ? (cfg.war?.activeDays || 7) : 0;
    const list = [...g.members].sort((a, b) => (b.wxp || 0) - (a.wxp || 0) || ROLE_RANK[a.role] - ROLE_RANK[b.role] || (b.xp || 0) - (a.xp || 0));
    const online = g.members.filter(isOn), lead = g.role === 'leader', alone = g.count <= 1;
    const reqs = g.requests.length ? `<div class="panel ux-gm-reqs"><h3>${$t('Заявки')} <small class="h-count">${g.requests.length}</small>${g.requests.length > 1 ? `<button class="btn ux-gm-all" data-a="gAcceptAll">${$t('Принять всех')}</button>` : ''}</h3>
        ${g.requests.map((p) => `<div class="ux-gm-req"><button class="ava ux-gm-rava" data-a="playerOpen" data-id="${p.id}" aria-label="${esc(p.nick)}">${playerAva(p)}</button>
          <button class="grow ux-gm-rinfo" data-a="playerOpen" data-id="${p.id}"><b class="${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</b>
            <small>${$t('ур. {0}', p.level)} · ${fmt(p.trophies)} ${trophySm} · ${$t('сила {0}', fmt(p.power || 0))}</small>
            <small>${$t('остров {0}', (p.island || 0) + 1)} · ${$t('подана {0}', ago(p.at))}</small>${p.raw ? `<q class="ux-gm-rnote">${esc(p.raw)}</q>` : ''}</button>
          <span class="ux-gm-racts"><button class="btn primary" data-a="gAccept" data-id="${p.id}">${$t('Принять')}</button><button class="btn ux-gm-no" data-a="gDecline" data-id="${p.id}" aria-label="${$t('Отклонить')}">✕</button></span></div>`).join('')}</div>` : '';
    return `${headHtml(g)}
      ${weekHtml(g)}
      <button class="btn primary block ux-gm-invite" data-a="gInvite">${ICG('friend-add')}<span>${$t('Пригласить в гильдию')}</span><small>${$t('мест: {0}', Math.max(0, g.max - g.count))}</small></button>
      ${reqs}
      <div class="panel ux-gm-roster"><h3>${$t('Участники')} <small>${g.count} / ${g.max}</small></h3>
        ${online.length ? `<div class="ux-gm-onl"><span class="ux-gm-oav">${online.slice(0, 5).map((p) => `<i class="ava">${playerAva(p)}</i>`).join('')}</span><span>${$t('В сети {0} из {1}', online.length, g.count)}</span></div>` : ''}
        <div class="ux-gm-cols"><span>${$t('по вкладу за неделю')}</span>${need ? `<span>${$t('сундук — от {0}', need)}</span>` : ''}</div>
        <div class="ux-gm-list">${list.map((p, i) => rosterRow(p, i + 1, need, warDays)).join('')}</div></div>
      ${war.on() ? logHtml(g) : ''}
      ${chronHtml(g)}
      <button class="ux-gm-out" data-a="${lead && alone ? 'gDisbandAsk' : 'gLeaveAsk'}">${EXIT}<span>${lead && alone ? $t('Распустить гильдию') : $t('Выйти из гильдии')}</span></button>`;
  }

  function homeHtml(g) {
    const t = tabNow();
    return `${tabsHtml(g)}${t === 'chat' ? chatHtml(g) : t === 'war' ? war.warHtml() : t === 'shop' ? war.lootHtml() : t === 'board' ? board.boardHtml() : t === 'log' ? logHtml(g) : membersHtml(g)}`;
  }

  // Первый раз страница ждёт сервер (заготовка загрузки). Вкладку открыли снова (S.gStale ставит reset) — сразу
  // показываем то, что уже есть, и тихо сверяемся: раньше каждый вход на вкладку начинался с заготовки, и на
  // мобильной сети страница появлялась через 0,4–0,6 с (а когда сеть занята роликом острова — через несколько секунд).
  function guildPage() {
    if (!S.guild) { if (!S.pv) load(); return skel('rows'); }
    if (S.gStale && !S.pv) { S.gStale = false; reloadQuiet(true).then(inviteCheck, () => {}); }
    return S.guild.guild ? homeHtml(S.guild.guild) : lobbyHtml(S.guild.lobby);
  }
  // красная метка на вкладке меню: заявки ждут главу или заместителя или в чате есть непрочитанное (и вызовы на бой)
  // …или в битве гильдий остались атаки, ждёт награда за битву или сундук недели (часть «г»)
  const dot = () => (S.me?.guild?.requests || 0) > 0 || unreadN() > 0 || war.warN() > 0 || war.shopN() > 0 || !!war.shopNew?.();
  // метки непрочитанного — прямо в разметке, без перерисовки страницы (поле ввода и прокрутка остаются на месте)
  function syncBadges() {
    document.querySelector('.nav button[data-t="guild"] .nav-icon')?.classList.toggle('dot', dot());
    const b = $('#g-tab-n'), n = unreadN(), at = mentionN();
    if (b) { b.textContent = at ? '@' : n ? (n > 99 ? '99+' : n) : ''; b.hidden = !n && !at; b.classList.toggle('at', !!at); }
    const rb = $('#g-tab-r'), rq = S.guild?.guild?.requests.length || 0;
    if (rb) { rb.textContent = rq ? (rq > 99 ? '99+' : rq) : ''; rb.hidden = !rq; }
    for (const [id, k] of [['#g-tab-w', war.warN()], ['#g-tab-s', war.shopN()]]) { const el = $(id); if (el) { el.textContent = k || ''; el.hidden = !k; } }
    if (!war.shopNew?.()) $('#g-tab-sn')?.remove();
  }
  // число непрочитанных из фонового опроса (duel/inbox в app.js, раз в 4 с)
  function unread(n, at) {
    const g = S.me?.guild;
    if (!g || !(n >= 0) || chatOpen()) return;
    const m = at >= 0 ? at : g.mention || 0; // at — непрочитанные упоминания (gment); старый сервер их не шлёт
    if (g.unread === n && (g.mention || 0) === m) return;
    g.unread = n;
    g.mention = m;
    syncBadges();
  }

  // ---------- чат гильдии ----------
  // Лента — S.gChat = { gid, msgs, last, more, loaded, … }: сообщения своей гильдии по порядку, last — номер самого
  // нового, что знает клиент. Пока чат на экране, раз в 3 с идёт опрос guild/chat { since: last } (в покое — раз в 9 с;
  // в свёрнутой игре и в бою — нет): сервер отдаёт только новое и номера удалённых. Новые сообщения дописываются в
  // разметку, страница не перерисовывается — набранный текст и прокрутка не сбиваются. Набранное помнится в S.gDraft.
  // Читаешь старое — лента не прыгает: о новом говорит кнопка «вниз» со счётчиком. Первая сверка после входа в чат
  // ставит черту «новые сообщения» перед тем, что пришло, пока игрока не было (seen с сервера).
  // Чтобы чат не был «деревянным» (14.11.2026, проверка на профилях телефонов среднего класса): своё сообщение встаёт
  // в ленту сразу, полупрозрачным (очередь C.queue, класс ux-wait), а не после ответа сервера; ответ пришёл — оно на
  // том же месте становится обычным, отказ — исчезает, текст возвращается в поле. Сервер принимает одно сообщение в
  // секунду: написал два подряд — второе ждёт в очереди и уходит само, как только можно (pump), а не получает отказ.
  // Новое сообщение «подъезжает» из своего угла (ux-in), лента к нему едет плавно (glide), удалённое гаснет. Пока идёт
  // разговор (кто-то писал в последние 20 с), опрос вдвое чаще. Всё это — разовые движения transform / opacity; в
  // лёгком режиме и при «меньше движения» их нет.
  const TICK_MS = 1500, HOT_MS = 20e3, GROUP_MS = 5 * 60e3, KEEP = 400, SAY_MAX = 88, GAP_MS = 1150, QUEUE_MAX = 5;
  let pendKey = 0;
  const SEND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.2 20.6l18.3-8.6L3.2 3.4l-.4 6.7 11.4 1.9-11.4 1.9z"/></svg>';
  const stickerSrc = (id) => emoteSrc(id);
  const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M6 9.5l6 6 6-6"/></svg>';
  // «Закрепить» в меню сообщения — булавка (остальные значки меню — из общего чата)
  const IC_PIN = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 4.5h6l-.8 5.3 3 3.2H6.8l3-3.2zM12 13v6.5"/></svg>';
  function chat() {
    const g = S.guild?.guild;
    if (!g) return null;
    // cu — номер последнего изменения карточек вызовов, который видел клиент; stk — открыт лоток стикеров; reply — на какое
    // сообщение отвечаем ({ id, uid, nick, raw, st? } — полоса над полем ввода)
    if (!S.gChat || S.gChat.gid !== g.id) S.gChat = { gid: g.id, msgs: [], last: 0, more: false, loaded: false, busy: false, shown: false, enter: false, newId: 0, below: 0, fromBottom: 0, wait: 0, asked: new Set(), queue: [], sentAt: 0, glide: 0, hot: 0, cu: 0, stk: false, reply: null };
    return S.gChat;
  }
  // время сообщения — серверное; на экране — по часам телефона
  const local = (t) => new Date(t - (S.offset || 0));
  const dayOf = (t) => local(t).toDateString();
  const timeOf = (t) => local(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  function dayName(t) {
    const d = local(t), n = new Date();
    const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400e3);
    return days === 0 ? $t('сегодня') : days === 1 ? $t('вчера') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  }
  const memberBy = (id) => S.guild?.guild?.members.find((p) => p.id === id) || null;
  // Цвет ника — у каждого участника свой и постоянный (по id), восемь спокойных цветов: в живой ленте глазу легче отделять
  // людей (разбор чата 19.11.2026, п. 7). Цвет только в заливке; у кого свой цвет ника (nick-color) — его.
  const NICK_TINTS = ['#ffa8da', '#8fd3ff', '#ffd27a', '#7cf0c4', '#c9a6ff', '#ffb37a', '#b5e07a', '#ff9e9e'];
  const nickTint = (uid) => NICK_TINTS[Math.abs(Number(uid) || 0) % NICK_TINTS.length];
  // то, от чего зависит вид сообщений: кто в составе, с какими авами, никами и ролями (без «был в сети» и опыта)
  const faces = (g) => JSON.stringify(g.members.map(({ lastSeen, xp, wxp, trophies, joinedAt, ...p }) => p)) + g.role;
  // Сообщение. Подряд от одного автора (в пределах пяти минут) — без авы и ника. Автор не в составе (вышел) — вместо
  // авы первая буква ника. Нажатие на аву — профиль игрока; на сообщение — меню (ответить, копировать, профиль, удалить —
  // openMenu ниже); у ответа — цитата исходного над текстом (m.re, quoteHtml).
  // Время — мелко в нижнем правом углу плашки: в строке стоит его невидимая копия (держит место в конце последней
  // строки), видимое рисует small::after из data-t (стили — «чат гильдии» в skin.css). m.tmp — своё сообщение ждёт
  // ответа сервера (ux-wait и data-p — номер в очереди; у его черты дня — тоже, чтобы снять их вместе); pop —
  // сообщение «подъезжает» (ux-in).
  // Стикер (m.st — эмоция из боя) — картинка без плашки, время — фишкой на ней; нажатие — её голос и то же меню, что у
  // текста. Карточка вызова на бой (m.duel) — во всю ширину ленты, без авы:
  // автор, режим, места и кнопки — внутри (board.chatCard); после карточки сообщения снова идут с авой.
  function msgHtml(m, prev, C, pop = false) {
    const mine = m.uid === S.me.id;
    const day = !prev || dayOf(prev.at) !== dayOf(m.at);
    const fresh = !m.tmp && m.id === C.newId;
    const wait = m.tmp ? ` data-p="${m.key}"` : '';
    const lines = `${day ? `<div class="ux-g-day${m.tmp ? ' ux-wait' : ''}"${wait}><span>${dayName(m.at)}</span></div>` : ''}${fresh ? `<div class="ux-g-day new" id="g-new"><span>${$t('новые сообщения')}</span></div>` : ''}`;
    if (m.duel) return `${lines}<div class="ux-g-msg ux-g-dm start${pop ? ' ux-in' : ''}" data-m="${m.id}"><div class="ux-g-dc s-${m.duel.s}" data-c="${m.id}">${board.chatCard(m.duel, m)}</div></div>`;
    // просьба об осколках — карточкой во всю ширину, как вызов (19.11.2026, разбор чата, п. 11)
    if (m.req) return `${lines}<div class="ux-g-msg ux-g-dm start${pop ? ' ux-in' : ''}" data-m="${m.id}"><div class="ux-g-dc ux-g-rq s-${m.req.s}" data-q="${m.id}">${reqHtml(m.req, m)}</div></div>`;
    // событие гильдии — тонкой строкой, как черта дня (п. 6): тот же текст, что в журнале
    if (m.ev) return `${lines}<div class="ux-g-msg ux-g-evm${pop ? ' ux-in' : ''}" data-m="${m.id}"><div class="ux-g-ev"><i class="ux-g-lk ${LOG_KIND[m.ev.t] || ''}"></i><span>${(LOG[m.ev.t] || (() => ''))(m.ev)}</span><small>${esc(timeOf(m.at))}</small></div></div>`;
    const start = day || fresh || prev.uid !== m.uid || m.at - prev.at > GROUP_MS || !!prev.duel || !!prev.req || !!prev.ev;
    const p = start && !mine ? memberBy(m.uid) : null;
    const time = esc(timeOf(m.at));
    const who = start && !mine ? `<div class="ux-g-who"><span class="${p?.nickColor ? 'nick-color' : ''}"${p?.nickColor ? '' : ` style="--nc:${nickTint(m.uid)}"`}>${esc(m.nick)}</span>${p ? roleChip(p.role) : ''}</div>` : '';
    const row = `<div class="ux-g-msg${mine ? ' mine' : ''}${start ? ' start' : ''}${m.st ? ' ux-g-sm' : ''}${m.tmp ? ' ux-wait' : ''}${pop ? ' ux-in' : ''}"${m.tmp ? wait : ` data-m="${m.id}"`}>`
      + (mine ? '' : start ? `<button class="ux-g-avb" data-a="playerOpen" data-id="${m.uid}" aria-label="${esc(m.nick)}"><span class="ava">${p ? playerAva(p) : `<b class="ux-g-noava">${esc([...String(m.nick || '?')][0])}</b>`}</span></button>` : '<i class="ux-g-gap"></i>');
    // хвастовство (п. 8): Mythic из крутки или Преображение — от имени игрока, карты с именами; удалить нельзя
    if (m.brag) {
      const ids = (m.brag.ids || []).filter((id) => S.CARDS[id]).slice(0, 3), tf = m.brag.w === 'transform';
      return `${lines}${row}<div class="ux-g-brag ${tf ? 'tf' : 'my'}">${who}<div class="ux-g-brag-h"><b>${tf ? $t('Преображение!') : $t('Mythic из крутки!')}</b></div>`
        + `<div class="ux-g-brag-cs" data-n="${ids.length}">${ids.map((id) => `<div class="ux-g-brag-c">${cardHtml(id, { mini: true, noVerse: true })}<small>${esc(S.CARDS[id].name)}${(m.brag.open || []).includes(id) ? `<em>${$t('новая')}</em>` : ''}</small></div>`).join('')}</div>`
        + `<small data-t="${time}">${time}</small></div></div>`;
    }
    if (m.st) {
      return `${lines}${row}<div class="ux-g-st"${m.tmp ? '' : ` data-a="gStk" data-id="${m.id}" data-e="${esc(m.st)}"`}>${who}${m.re ? quoteHtml(m.re, mine) : ''}`
        + `<img src="${stickerSrc(esc(m.st))}" alt="${esc(emoName(m.st))}" width="256" height="256" decoding="async" draggable="false"><small data-t="${time}">${time}</small></div></div>`;
    }
    // упоминания (@ник, п. 13): ники подсвечены; упомянули самого игрока — у пузыря своя кромка
    const atMe = !mine && !!m.men?.includes(S.me.id);
    return `${lines}${row}<div class="ux-g-bub${atMe ? ' ux-g-atme' : ''}"${m.tmp ? '' : ` data-a="gMsg" data-id="${m.id}"`}>${who}${m.re ? quoteHtml(m.re, mine) : ''}`
      + `<span class="ux-g-txt">${m.men?.length ? hlMen(m.raw, m.men) : esc(m.raw)}</span><small data-t="${time}">${time}</small></div></div>`;
  }
  // @ник в тексте — подсветкой (ники длиннее — первыми: «@Мей Ли» не разрежется на «@Мей»)
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function hlMen(raw, men) {
    const nicks = men.map((id) => ({ id, nick: (id === S.me.id ? S.me.nick : memberBy(id)?.nick) || '' })).filter((x) => x.nick).sort((a, b) => b.nick.length - a.nick.length);
    if (!nicks.length) return esc(raw);
    let out = '', k = 0;
    for (const mt of raw.matchAll(new RegExp(`@(${nicks.map((x) => reEsc(x.nick)).join('|')})`, 'giu'))) {
      const hit = nicks.find((x) => x.nick.toLowerCase() === mt[1].toLowerCase());
      out += `${esc(raw.slice(k, mt.index))}<b class="ux-g-at${hit?.id === S.me.id ? ' me' : ''}">${esc(mt[0])}</b>`;
      k = mt.index + mt[0].length;
    }
    return out + esc(raw.slice(k));
  }
  // карточка вызова поменялась (опрос принёс её новый вид) — на месте, без пересборки ленты
  function patchCard(el, m) {
    if (m.req) {
      const q = el?.querySelector(`.ux-g-rq[data-q="${m.id}"]`);
      if (!q) return;
      const h = reqHtml(m.req, m), c = `ux-g-dc ux-g-rq s-${m.req.s}`;
      if (q._h !== h) { q.innerHTML = h; q._h = h; }
      if (q.className !== c) q.className = c;
      return;
    }
    const box = el?.querySelector(`.ux-g-dc[data-c="${m.id}"]`);
    if (!box) return;
    const html = board.chatCard(m.duel, m), cls = `ux-g-dc s-${m.duel.s}`;
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
    if (box.className !== cls) box.className = cls;
  }
  // Просьба об осколках (19.11.2026, п. 11; сервер — game/guild-req.js): тянка, сколько собрано, кто дарил; другим —
  // «Подарить осколок» с искрами за него или почему нельзя; собранная или закрытая — без кнопки
  function reqHtml(q, m) {
    const c = S.CARDS[q.card];
    if (!c) return '';
    const open = q.s === 'open' && q.until > now();
    const v = (S.roster.verses || []).find((x) => x.id === c.verse);
    const dn = (q.donors || []).slice(0, 6).map((d) => `<i class="ava">${playerAva(d)}</i>`).join('');
    const state = q.s === 'done' ? `<em class="ok">${$t('собрано')}</em>` : open ? `<small>${$t('до {0}', esc(timeOf(q.until)))}</small>` : `<small>${$t('просьба закрыта')}</small>`;
    const act = !open || q.mine ? '' : q.can
      ? `<button class="btn primary ux-g-rq-go" data-a="gReqGive" data-id="${m.id}"><span>${$t('Подарить осколок')}</span><em>+${q.give}<img src="/visuals/icons/iskra.webp?v=2" alt="" width="160" height="160"></em></button>`
      : `<div class="small muted ux-g-why">${esc(q.why || '')}</div>`;
    return `<div class="ux-g-dc-top"><i class="ux-g-rq-ic"><img src="/visuals/icons/req.webp?v=2" alt="" width="160" height="160" draggable="false"></i><b>${q.mine ? $t('Твоя просьба') : esc(m.nick)}</b><span>${q.mine ? '' : $t('просит осколки')}</span></div>
      <div class="ux-g-rq-row"><div class="ux-g-rq-card">${cardHtml(q.card, { mini: true, noVerse: true })}</div>
        <div class="ux-g-rq-mid"><div class="ux-g-rq-nm"><b>${esc(c.name)}</b><small>${esc(S.roster.rarity?.[c.rarity]?.label || '')}${v ? ` · ${esc(v.short || v.name)}` : ''}</small></div>
          <div class="ux-g-rq-bar"><i style="transform:scaleX(${Math.min(1, q.got / q.need).toFixed(3)})"></i></div>
          <div class="ux-g-rq-meta"><b>${q.got} / ${q.need}</b>${dn ? `<span class="ux-g-rq-dn">${dn}</span>` : ''}${state}</div></div></div>${act}`;
  }
  function listHtml(C) {
    if (!C.loaded) return `<div class="ux-g-note">${$t('Загружаем сообщения…')}</div>`;
    const all = C.queue.length ? [...C.msgs, ...C.queue] : C.msgs;
    if (!all.length) {
      return `<div class="eg2 sm ux-g-note"><img src="/visuals/empty/friends.webp" alt="" width="512" height="512" loading="lazy" decoding="async">
        <div class="eg2-txt"><b>${$t('В чате пока тихо')}</b><p>${board.inChat() ? $t('Напиши первым или позови на бой кнопкой со шпагами.') : $t('Напиши первым.')}</p></div></div>`;
    }
    // история кончилась — в начале ленты строка: сообщения хранятся сутки (сервер с GUILD.chat.keepHours, 17.11.2026)
    const keep = !C.more && G().chat?.keepHours ? `<div class="ux-g-keep">${$t('Сообщения хранятся {0} ч.', G().chat.keepHours)}</div>` : '';
    return `${C.more ? `<button class="btn ux-g-older" data-a="gOlder">${$t('Показать раньше')}</button>` : keep}${all.map((m, i) => msgHtml(m, all[i - 1], C)).join('')}`;
  }
  const miniHtml = (g) => `<div class="ux-g-mini" data-a="gdTab" data-t="members">${emG(g)}<b>${esc(g.name)}</b><small>${$t('ур. {0}', g.level)} · ${g.count} / ${g.max}</small></div>`;
  // Поле ввода — textarea в одну строку: длинное сообщение переносится, и поле растёт до трёх строк (fitSay), а не
  // уезжает за край, как в input. Enter отправляет, переносов строк в сообщении нет. Кнопка «Отправить» приглушена,
  // пока поле пустое (syncSay).
  // С части «б» (15.11.2026, хозяин игры: «перенести дружеские бои в чат», «чтоб можно было кидать стикеры в чат»): слева
  // от поля — «+»: окно «Дружеский бой» (board, вызов встаёт в ленту карточкой); в самом поле справа — кнопка стикеров:
  // над строкой ввода открывается лоток с эмоциями из боя (5 × 2), нажатие — стикер в чат, лоток закрывается. Курсор в
  // поле — лоток закрывается (клавиатура и лоток не открыты вместе). Нет этого на сервере (старый сервер) — кнопок нет.
  function chatHtml(g) {
    const C = chat();
    if (!C.shown) C.newId = 0; // вход в чат: прежняя черта «новые сообщения» снимается до сборки ленты — второй раз её не собираем
    const st = !!G().chat?.stickers && emoIds().length > 0;
    // шапки гильдии («имя · ур. · состав») над чатом нет — место ленте (разбор чата 19.11.2026, п. 3; всё это есть в «Составе»)
    // 19.11.2026 (разбор чата): над лентой — объявление главы (п. 9); над строкой ввода — кто в сети, быстрые фразы,
    // «Попросить осколки», подсказки @ника (qlSync, п. 3, 4, 11, 13); заглушённому вместо строки ввода — до какого времени
    const muted = C.mute > now();
    return `<div class="ux-g-warw" id="g-war"${C.war ? '' : ' hidden'}>${warStripHtml(C.war)}</div><div class="ux-g-annw" id="g-ann"${C.pin ? '' : ' hidden'}>${annHtml(C.pin)}</div><div class="ux-g-chat"><div class="ux-g-msgs" id="g-msgs"${replyOn() ? ' data-swl' : ''}>${listHtml(C)}</div>
        <button class="ux-g-down" data-a="gDown" aria-label="${$t('К новым сообщениям')}" hidden>${DOWN}<b></b></button>
        <i class="ux-wc-swi ux-g-swi" id="g-swi" aria-hidden="true" hidden>${IC_REPLY}</i>
        <div class="ux-g-catch" id="g-catch" data-a="gMenuX" hidden></div><div class="ux-wc-menu ux-g-menu" id="g-menu" role="menu" hidden></div></div>
      <div class="ux-g-pin" id="g-pin" hidden></div>
      ${st && C.stk ? trayHtml(false) : ''}
      <div class="ux-g-ql" id="g-ql" hidden></div>
      ${muted ? '' : `<div class="ux-wc-rbar ux-g-rbar" id="g-rbar"${C.reply ? '' : ' hidden'}>${rbarHtml(C)}</div>`}
      ${muted ? `<div class="ux-g-say ux-g-muted"><i class="ux-g-mute-ic"><img src="/visuals/icons/mute.webp?v=2" alt="" width="160" height="160"></i><span>${$t('Тебя заглушили в чате до {0}', esc(timeOf(C.mute)))}</span></div>`
        : `<div class="ux-g-say">${board.inChat() ? `<button class="ux-g-plus" data-a="gdDuelOpen" aria-label="${$t('Дружеский бой')}"><img src="/visuals/icons/duel.webp?v=2" alt="" width="160" height="160" draggable="false"></button>` : ''}
        <div class="ux-g-in${st ? ' st' : ''}"><textarea class="field" id="g-say" rows="1" maxlength="${G().chat.max}" autocomplete="off" enterkeyhint="send" placeholder="${$t('Сообщение')}">${esc(S.gDraft || '')}</textarea>
          ${st ? `<button class="ux-g-stkb${C.stk ? ' on' : ''}" data-a="gStkTray" aria-label="${$t('Стикеры')}" aria-pressed="${!!C.stk}"><img src="/visuals/icons/sticker.webp?v=2" alt="" width="160" height="160" draggable="false"></button>` : ''}</div>
        <button class="btn primary${(S.gDraft || '').trim() ? '' : ' ux-off'}" data-a="gSay" aria-label="${$t('Отправить')}">${SEND}</button></div>`}`;
  }
  // ---- битва гильдий над лентой (19.11.2026, разбор чата, п. 6: «пока идёт битва, сверху строка „312 : 280 · до конца
  // 5 ч · у тебя 2 атаки · В бой“») ----
  // Идёт битва — счёт (свой первым: ведём — мятный, отстаём — розовый), соперник и до конца, справа — «В бой · N» (атаки
  // игрока) или почему нет; кончилась, а награда ждёт — итог и «Забрать». Нажатие — вкладка «Битва». Данные — war в
  // ответе ленты (api.js chatOut → guild-war.js warChat); нет битвы — строки нет.
  function warStripHtml(w) {
    if (!w) return '';
    const lead = w.a > w.b ? 'up' : w.a < w.b ? 'dn' : '';
    const title = w.on ? $t('Битва гильдий') : { win: $t('Победа в битве'), loss: $t('Поражение в битве'), draw: $t('Ничья в битве') }[w.r] || $t('Битва гильдий');
    // время — первым: длинное имя гильдии соперника уходит в многоточие, а «до конца …» остаётся на виду
    const sub = w.on ? `${$t('до конца {0}', fmtLeft ? fmtLeft(Math.max(0, w.until - now())) : '')} · ${$t('против «{0}»', esc(w.vs))}` : $t('против «{0}»', esc(w.vs));
    const go = !w.on ? `<span class="ux-g-war-go gold">${$t('Забрать')}</span>`
      : !w.in ? `<span class="ux-g-war-go off">${$t('не в составе')}</span>`
        : w.left ? `<span class="ux-g-war-go" aria-label="${$t('В бой: атак осталось {0}', w.left)}">${$t('В бой')}<em>${w.left}</em></span>` : `<span class="ux-g-war-go off">${$t('атаки сделаны')}</span>`;
    return `<button class="ux-g-war${w.on ? '' : ' done'}" data-a="gWarGo"><i class="ux-g-war-ic"><img src="/visuals/icons/swords.webp?v=2" alt="" width="160" height="160" draggable="false"></i>`
      + `<span class="ux-g-war-sc ${lead}"><em>${w.a}</em><i>:</i><em>${w.b}</em></span>`
      + `<span class="ux-g-war-t"><b>${title}</b><small>${sub}</small></span>${go}</button>`;
  }
  function warSync() {
    const box = $('#g-war');
    if (!box) return;
    const html = warStripHtml(S.gChat?.war);
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
    box.hidden = !html;
  }
  // ---- объявление главы (п. 9) ----
  const annHtml = (p) => (p ? `<button class="ux-g-ann" data-a="gAnn"><i class="ux-g-ann-ic"><img src="/visuals/icons/ann.webp?v=2" alt="" width="160" height="160" draggable="false"></i><span class="ux-g-ann-t"><b>${esc(p.nick)}</b> ${esc(p.raw)}</span></button>` : '');
  function annSync() {
    const box = $('#g-ann');
    if (!box) return;
    const html = annHtml(S.gChat?.pin);
    if (box._h !== html) { box.innerHTML = html; box._h = html; }
    box.hidden = !html;
  }
  // ---- строка над полем ввода: кто в сети, быстрые фразы, «Попросить осколки», подсказки @ника ----
  // Кто в сети (п. 4) — из каждого ответа ленты (сервер: GUILD.chat.onlineMs). Фразы (п. 3) — пока поле пустое и лоток
  // стикеров закрыт; нажатие — сразу в чат той же очередью, что текст. Пишешь «@…» — вместо фраз ники участников (п. 13).
  const PHRASES = () => [$t('Привет!'), $t('Кто в бой?'), 'GG', $t('Спасибо!'), $t('Удачи!'), $t('Ура!')];
  const onlineMembers = () => (S.gChat?.on || []).map((id) => memberBy(id)).filter(Boolean);
  // «@ник» у курсора: что набрано после @ (null — курсор не после @)
  function atQuery(inp) {
    if (!inp || document.activeElement !== inp) return null;
    const v = inp.value.slice(0, inp.selectionEnd ?? inp.value.length), k = v.lastIndexOf('@');
    if (k < 0 || (k > 0 && !/\s/.test(v[k - 1]))) return null;
    const q = v.slice(k + 1);
    return q.length > 16 || /\s\s/.test(q) ? null : q;
  }
  // можно ли сейчас попросить: просьба раз в GUILD.req.everyHours (Common или Rare; в воскресенье вместо них — Epic:
  // me.guild.reqEpic, сервер считает воскресенье по Москве и то, что Epic сегодня ещё не просили)
  const reqDaily = () => (S.me?.guild?.reqNext || 0) <= now();
  const reqEpic = () => !!S.me?.guild?.reqEpic && reqDaily();
  const reqReady = () => {
    const g = S.guild?.guild, R = G().req;
    return !!(R && board.on() && g && reqDaily() && now() - (g.joinedAt || 0) >= R.days * 86400e3);
  };
  function qlInner() {
    const C = S.gChat;
    if (!C || C.stk || C.mute > now()) return '';
    const inp = $('#g-say'), on = onlineMembers();
    const left = on.length ? `<button class="ux-g-on" data-a="gOnline" aria-label="${$t('Кто в сети')}"><span class="ux-g-on-av">${on.slice(0, 3).map((p) => `<i class="ava">${playerAva(p)}</i>`).join('')}</span><b>${on.length}</b><small>${$t('в сети')}</small></button>` : '';
    const q = atQuery(inp);
    let chips = '';
    if (q !== null) {
      const low = q.toLowerCase();
      chips = (S.guild?.guild?.members || []).filter((p) => p.id !== S.me.id && p.nick.toLowerCase().startsWith(low)).slice(0, 6)
        .map((p) => `<button class="ux-g-qc at" data-a="gAt" data-id="${p.id}"><i class="ava">${playerAva(p)}</i>@${esc(p.nick)}</button>`).join('');
    } else if (!(inp ? inp.value : S.gDraft || '').trim()) {
      chips = (reqReady() ? `<button class="ux-g-qc rq" data-a="gReqNew"><img src="/visuals/icons/req.webp?v=2" alt="" width="160" height="160">${$t('Попросить осколки')}</button>` : '')
        + PHRASES().map((t, i) => `<button class="ux-g-qc" data-a="gQuick" data-i="${i}">${esc(t)}</button>`).join('');
    }
    // на компьютере ряд листается колесом, перетаскиванием и стрелками по краям (HS_ROWS в app.js — обёртка .hs-wrap)
    return left || chips ? `${left}${chips ? `<div class="hs-wrap mid ux-g-qhs"><div class="ux-g-qcs">${chips}</div>${hsArrows?.() || ''}</div>` : ''}` : '';
  }
  function qlSync() {
    const box = $('#g-ql');
    if (!box) return;
    const html = qlInner();
    if (box._h === html) { box.hidden = !html; return; }
    // строка пересобирается (кто в сети, подсказки) — лента фраз остаётся, где её пролистали
    const left = box.querySelector('.ux-g-qcs')?.scrollLeft || 0;
    box.innerHTML = html;
    box._h = html;
    box.hidden = !html;
    const row = box.querySelector('.ux-g-qcs');
    if (row && left) row.scrollLeft = left;
    hsUpdate?.(); // стрелки по краям — где есть что листать
  }
  const trayHtml = (pop) => `<div class="ux-g-stk deck${pop ? ' ux-in' : ''}" id="g-stk">${emoIds().map((id) => `<button data-a="gStkSend" data-e="${id}" aria-label="${esc(emoName(id))}"><img src="${stickerSrc(id)}" alt="" width="256" height="256" draggable="false" decoding="async"></button>`).join('')}</div>`;
  // открыть или закрыть лоток стикеров — в разметке, без перерисовки (набранное и прокрутка ленты остаются)
  function setTray(on) {
    const C = S.gChat;
    if (!C) return;
    C.stk = on;
    const box = $('#g-stk'), btn = $('.ux-g-stkb');
    if (btn) { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); }
    if (on && !box) { $('#g-ql')?.insertAdjacentHTML('beforebegin', trayHtml(!calm())); emoteLoad?.(); emoLiveLoad?.(); }
    else if (!on && box) box.remove();
    qlSync();
  }
  function fitSay() {
    const i = $('#g-say');
    if (!i) return;
    // Текст стал короче — сначала к одной строке: высота содержимого сама не уменьшается. Пока текст растёт, высоту не
    // сбрасываем: иначе на каждую букву заново раскладывалась бы и лента над полем.
    const len = i.value.length;
    if (len < (i._len || 0) && i.style.height) i.style.height = '';
    i._len = len;
    const h = Math.min(SAY_MAX, i.scrollHeight + 2); // + рамка
    if (h > i.offsetHeight + 1) i.style.height = `${h}px`;
  }
  function syncSay() {
    const i = $('#g-say');
    $('.ux-g-say .btn')?.classList.toggle('ux-off', !i?.value.trim());
    qlSync();
  }

  const nearBottom = (el) => el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  const toBottom = (el) => { el.scrollTop = el.scrollHeight; };
  // лента «прижата к низу»: стоит у последнего сообщения или как раз едет к нему
  const pinned = (el, C) => (C?.glide || 0) > performance.now() || nearBottom(el);
  const LESS = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const calm = () => !!LESS?.matches || document.documentElement.classList.contains('lite');
  // Плавно к последнему сообщению: новое не «прыгает», а подъезжает. Далеко (больше полутора экранов), в лёгком
  // режиме и при «меньше движения» — сразу. Пока лента едет, она считается прижатой к низу (C.glide).
  function glide(el, C) {
    const top = el.scrollHeight - el.clientHeight, d = top - el.scrollTop;
    if (d > 2 && d < el.clientHeight * 1.5 && !calm()) { C.glide = performance.now() + 500; el.scrollTo({ top, behavior: 'smooth' }); }
    else { C.glide = 0; el.scrollTop = top; }
    C.fromBottom = 0;
  }
  function showDown(C) {
    const b = $('.ux-g-down');
    if (!b) return;
    b.hidden = !C.below;
    b.lastElementChild.textContent = C.below > 99 ? '99+' : C.below || '';
  }
  function onScroll(e) {
    const C = S.gChat, el = e.currentTarget;
    if (!C) return;
    C.fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (C.glide && C.fromBottom < 2) C.glide = 0;
    if (C.below && C.fromBottom < 48) { C.below = 0; showDown(C); }
    if (menuFor && performance.now() - menuAt > 250) closeMenu(); // ленту листают — меню сообщения закрывается
  }
  // Верхние 36 px ленты — растворение (маска в skin.css, отступ ленты сверху такой же): то, что надо показать у верхнего
  // края, ставится ниже него
  const fadeOf = (el) => parseFloat(getComputedStyle(el).paddingTop) || 0;
  // Лента держится за низ: её высота меняется (клавиатура открылась или закрылась, спряталась строка с названием
  // гильдии) — то, что было у нижнего края, там и остаётся: последние сообщения не уходят под поле ввода.
  let sizeWatch = null;
  function watchSize(el) {
    sizeWatch?.disconnect();
    sizeWatch = null;
    if (!el || !window.ResizeObserver) return;
    sizeWatch = new ResizeObserver(() => {
      const C = S.gChat;
      if (!C || !el.isConnected) return;
      const low = C.glide > performance.now() || C.fromBottom < 48;
      el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - (low ? 0 : C.fromBottom));
      if (menuFor) { const row = rowOf(menuFor); if (row) { menuAt = performance.now(); placeMenu(row); } else closeMenu(); }
    });
    sizeWatch.observe(el);
  }
  function zeroUnread() {
    const g = S.me?.guild;
    if (g?.unread) g.unread = 0;
    if (g?.mention) g.mention = 0;
    syncBadges();
  }

  // ---- ответ на сообщение (28.11.2026, хозяин игры: «сделай так чтоб в основном боте в гильдии можно было отвечать на
  // определенное сообщение пользователя как в общем чате») ----
  // Как в общем чате (world-chat.js): нажатие по сообщению (долгое нажатие, правая кнопка мыши) — меню «Ответить /
  // Копировать / Профиль», у своего — «Удалить» (первое нажатие спрашивает, второе удаляет); главе и заместителям — ещё
  // «Закрепить» и «Удалить» у любого (до этого нажатие открывало окно «Удалить сообщение?»). Смахнуть сообщение влево —
  // сразу ответ. Над полем ввода — полоса «Ответ ‹ник›» с крестиком; ответить можно текстом, быстрой фразой и стикером.
  // В ответе — цитата (ник цветом автора и начало исходного), нажатие по ней — лента едет к исходному и подсвечивает его;
  // исходное стёрто — «Сообщение удалено». Отвечают на текст и стикеры; у карточек (вызов, просьба, хвастовство) и строк
  // событий меню нет. Сервер — game/guild.js (re в guild/say и в ленте); нет GUILD.chat.reply (старый сервер) — «Ответить»
  // и смахивания нет. Разметка и вид меню, значка смахивания, цитаты и полосы — классы общего чата (ux-wc-*), отличия —
  // блок GREPLY28 в skin.css. Затемнения поверх ленты нет: лента гильдии под маской, слой лёг бы и на выбранное сообщение, —
  // пока меню открыто, гаснут остальные сообщения (ux-g-menuon).
  const SWIPE_AT = 54, SWIPE_MAX = 74, PRESS_MS = 420, RE_SHOW = 90;
  const replyOn = () => !!G()?.chat?.reply;
  const clip = (s, n = RE_SHOW) => { const a = [...String(s || '')]; return a.length > n ? `${a.slice(0, n).join('')}…` : a.join(''); };
  // текст или стикер, уже принятый сервером: у них есть меню, на них отвечают
  const talk = (m) => !!m && !m.tmp && !m.duel && !m.req && !m.ev && !m.brag;
  const msgOfRow = (row) => (row?.dataset.m ? S.gChat?.msgs.find((m) => m.id === Number(row.dataset.m)) || null : null);
  const rowOf = (m) => (m ? $(`#g-msgs .ux-g-msg[data-m="${m.id}"]`) : null);
  // стикер в цитате и в полосе ответа — маленькой картинкой фоном (не <img>: у .ux-g-st img свои правила и свой поиск)
  const stMini = (st) => `<i class="ux-g-cit-st" style="background-image:url('${stickerSrc(esc(st))}')"></i>${$t('Стикер')}`;
  // Цитата в ответе. В своём пузыре она белая — цвета ников на сиреневом спорят.
  function quoteHtml(re, mine) {
    if (re.gone) return `<span class="ux-wc-q ux-g-cit gone"><b>${$t('Сообщение удалено')}</b></span>`;
    return `<button type="button" class="ux-wc-q ux-g-cit" data-a="gQuote" data-id="${re.id}"${mine ? '' : ` style="--qc:${nickTint(re.uid)}"`}><b>${esc(re.nick)}</b><span>${re.st ? stMini(re.st) : esc(re.raw)}</span></button>`;
  }
  function rbarHtml(C) {
    const r = C?.reply;
    if (!r) return '';
    return `<i class="ux-wc-rbar-ic">${IC_REPLY}</i><button type="button" class="ux-wc-rbar-q" data-a="gReplyGo" style="--qc:${nickTint(r.uid)}"><b>${$t('Ответ {0}', `<span>${esc(r.nick)}</span>`)}</b><small>${r.st ? stMini(r.st) : esc(r.raw)}</small></button>`
      + `<button type="button" class="ux-wc-rbar-x" data-a="gReplyX" aria-label="${$t('Отменить ответ')}">${IC_CLOSE}</button>`;
  }
  function rbarSync(pop = false) {
    const box = $('#g-rbar');
    if (!box) return;
    const html = rbarHtml(S.gChat);
    box.innerHTML = html;
    box.hidden = !html;
    box.classList.remove('ux-in');
    if (pop && html && !calm()) { void box.offsetWidth; box.classList.add('ux-in'); }
  }
  // полоса ответа над полем; курсор — в поле (открыт лоток стикеров — остаётся он: отвечают и стикером)
  function startReply(m) {
    const C = S.gChat;
    if (!C || !talk(m) || !replyOn() || C.mute > now()) return;
    closeMenu();
    C.reply = { id: m.id, uid: m.uid, nick: m.nick, raw: m.st ? '' : clip(m.raw), ...(m.st ? { st: m.st } : {}) };
    rbarSync(true);
    if (!C.stk) $('#g-say')?.focus({ preventScroll: true });
  }
  // К исходному сообщению: лента едет к нему, оно подсвечивается. Оно выше загруженного — подгружается история (до трёх
  // страниц); нет и там — его стёрли.
  async function jumpTo(id) {
    const C = S.gChat;
    if (!C || !$('#g-msgs')) return;
    for (let k = 0; k < 3 && !C.msgs.some((m) => m.id === id) && C.more && C.msgs[0]?.id > id; k++) await handlers.gOlder();
    const el = $('#g-msgs'), row = el?.querySelector(`.ux-g-msg[data-m="${id}"]`);
    if (!row) { toast($t('Сообщение уже удалено')); return; }
    C.glide = 0;
    const top = el.scrollTop + row.getBoundingClientRect().top - el.getBoundingClientRect().top - (el.clientHeight - row.offsetHeight) / 2;
    el.scrollTo({ top: Math.max(0, top), behavior: calm() ? 'auto' : 'smooth' });
    row.classList.remove('ux-g-flash');
    void row.offsetWidth;
    row.classList.add('ux-g-flash');
  }
  async function copyText(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {}
    if (!ok) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      document.body.append(ta);
      ta.select();
      try { ok = document.execCommand('copy'); } catch {}
      ta.remove();
    }
    toast(ok ? $t('Текст скопирован') : $t('Не удалось скопировать'), !ok);
  }
  // ---- меню сообщения ----
  let menuFor = null, menuAt = 0, swipeAnim = null;
  function openMenu(row) {
    const C = S.gChat, m = msgOfRow(row), box = $('#g-menu'), el = $('#g-msgs');
    if (!C || !talk(m) || !box || !el) return;
    closeMenu();
    // лента как раз плавно ехала к новому сообщению — встаёт: меню открывается у пузыря, который под пальцем
    if (C.glide > performance.now()) { C.glide = 0; el.scrollTo({ top: el.scrollTop, behavior: 'instant' }); }
    const mine = m.uid === S.me.id, officer = S.guild?.guild?.role !== 'member';
    const pin = !m.st && officer && !!G().chat?.pin;
    const html = (replyOn() && !(C.mute > now()) ? `<button type="button" role="menuitem" data-a="gMenuReply">${IC_REPLY}<span>${$t('Ответить')}</span></button>` : '')
      + (m.st ? '' : `<button type="button" role="menuitem" data-a="gMenuCopy">${IC_COPY}<span>${$t('Копировать')}</span></button>`)
      + (mine ? '' : `<button type="button" role="menuitem" data-a="gMenuProfile">${IC_USER}<span>${$t('Профиль')}</span></button>`)
      + (pin ? `<button type="button" role="menuitem" data-a="gMenuPin">${IC_PIN}<span>${C.pin?.id === m.id ? $t('Открепить') : $t('Закрепить')}</span></button>` : '')
      + (mine || officer ? `<button type="button" role="menuitem" class="danger" data-a="gMenuDel">${IC_TRASH}<span>${$t('Удалить')}</span></button>` : '');
    if (!html) return;
    menuFor = m;
    menuAt = performance.now();
    row.classList.add('ux-g-sel');
    el.classList.add('ux-g-menuon');
    box.innerHTML = html;
    box.hidden = false;
    $('#g-catch').hidden = false;
    placeMenu(row);
    box.classList.remove('ux-in');
    if (!calm()) { void box.offsetWidth; box.classList.add('ux-in'); }
  }
  // Под пузырём, а не влезает — над ним; у своих — по правому краю пузыря, у чужих — по левому (и заново, когда меню выросло:
  // «Точно удалить?» — в две строки, и когда поменялась высота ленты или экрана). Пределы меню — вся страница гильдии: на
  // низком экране оно ложится на строку фраз и поле ввода, а не на само сообщение (в общем чате окно во весь экран, там
  // места хватает). Курсор в поле ввода (на телефоне открыта клавиатура) — пределы только лента: она точно на виду; не
  // помещается у пузыря и в ней — курсор снимается, клавиатура уходит, меню встаёт заново (watchSize, visualViewport).
  function placeMenu(row) {
    const box = $('#g-menu'), host = box?.parentElement, b0 = row?.querySelector('.ux-g-bub, .ux-g-st'), page = $('#content');
    if (!box || !host || !b0 || !page) return;
    const mine = row.classList.contains('mine');
    const body = host.getBoundingClientRect(), b = b0.getBoundingClientRect();
    const mw = box.offsetWidth, mh = box.offsetHeight, pad = 8;
    const fits = (lim) => b.bottom + 6 + mh <= lim.bottom - pad || b.top - 6 - mh >= lim.top + pad;
    let lim = body;
    const typing = document.activeElement?.id === 'g-say';
    if (!typing || !fits(body)) {
      if (typing) document.activeElement.blur();
      lim = page.getBoundingClientRect();
    }
    let top = b.bottom + 6, below = true;
    if (top + mh > lim.bottom - pad) { top = b.top - mh - 6; below = false; }
    if (top < lim.top + pad) { // не помещается ни под пузырём, ни над ним — туда, где места больше
      below = lim.bottom - b.bottom >= b.top - lim.top;
      top = below ? lim.bottom - mh - pad : lim.top + pad;
    }
    const left = Math.max(pad, Math.min(body.width - mw - pad, mine ? b.right - body.left - mw : b.left - body.left));
    box.style.top = `${Math.round(top - body.top)}px`;
    box.style.left = `${Math.round(left)}px`;
    box.style.setProperty('--mo', `${mine ? '100%' : '0'} ${below ? '0' : '100%'}`);
  }
  // клавиатура телефона ушла или пришла, экран повернули — меню встаёт заново у своего сообщения
  window.visualViewport?.addEventListener('resize', () => { if (!menuFor) return; const row = rowOf(menuFor); if (row) { menuAt = performance.now(); placeMenu(row); } else closeMenu(); });
  function closeMenu() {
    if (!menuFor) return false;
    menuFor = null;
    const el = $('#g-msgs'), box = $('#g-menu'), c = $('#g-catch');
    el?.classList.remove('ux-g-menuon');
    el?.querySelector('.ux-g-sel')?.classList.remove('ux-g-sel');
    if (box) box.hidden = true;
    if (c) c.hidden = true;
    return true;
  }
  // лента сейчас соберётся заново: меню закрывается (его сообщение станет другим узлом), возврат смахнутого снимается
  function beforePaint() {
    swipeAnim?.cancel();
    swipeAnim = null;
    closeMenu();
  }
  // Удалить (своё; главе и заместителям — любое): сообщение гаснет сразу, сервер его стирает, лента собирается без него; у
  // остальных оно гаснет со следующим опросом (gone). Отказ — сообщение возвращается.
  async function removeMsg(m) {
    closeMenu();
    const row = rowOf(m), quiet = calm();
    if (!quiet) row?.classList.add('ux-out');
    haptic?.('soft');
    try {
      const r = await api('guild/unsay', { id: m.id });
      const drop = () => applyChat({ msgs: [], gone: [r.gone], last: S.gChat?.last || 0 });
      if (row && !quiet) setTimeout(drop, 170); else drop();
    } catch {
      if (row?.isConnected) row.classList.remove('ux-out'); // причину отказа api уже показал уведомлением
    }
  }
  // Смахнуть влево — ответ (сообщение едет за пальцем, справа проступает стрелка; дотянул — щелчок вибрации); подержать
  // палец — меню. Вверх-вниз — обычная прокрутка ленты, вправо — соседняя вкладка, как везде (app.js: в ленте с data-swl
  // вкладку не листает только смахивание влево). pressed — меню открыто долгим нажатием: нажатие, которое придёт, когда
  // палец отпустят, его не закрывает.
  const T = { on: false, row: null, swi: null, x: 0, y: 0, dir: '', armed: false, timer: 0, pressed: false };
  function touchStart(e) {
    clearTimeout(T.timer);
    T.on = false;
    T.pressed = false;
    if (e.touches.length !== 1) return;
    const row = e.target.closest?.('.ux-g-msg');
    if (!row || !talk(msgOfRow(row)) || e.target.closest('.ux-g-avb')) return;
    const p = e.touches[0];
    Object.assign(T, { on: true, row, x: p.clientX, y: p.clientY, dir: '', armed: false });
    T.timer = setTimeout(() => {
      if (!T.on || T.dir || !row.isConnected) return;
      T.on = false;
      T.pressed = true;
      haptic?.('medium');
      openMenu(row);
    }, PRESS_MS);
  }
  function touchMove(e) {
    if (!T.on) return;
    const p = e.touches[0], dx = p.clientX - T.x, dy = p.clientY - T.y;
    if (!T.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      clearTimeout(T.timer);
      if (dx >= 0 || Math.abs(dx) < Math.abs(dy) * 1.25 || !replyOn() || S.gChat?.mute > now() || !T.row.isConnected) { T.on = false; return; }
      T.dir = 'h';
      closeMenu();
      swipeAnim?.cancel();
      swipeAnim = null;
      T.swi = $('#g-swi');
      const host = T.swi?.parentElement;
      if (host) {
        const b = host.getBoundingClientRect(), r = T.row.getBoundingClientRect();
        T.swi.style.top = `${Math.round(r.top - b.top + r.height / 2)}px`;
        T.swi.style.setProperty('--sw', '0');
        T.swi.hidden = false;
      }
    }
    if (e.cancelable) e.preventDefault();
    const d = Math.max(-SWIPE_MAX, Math.min(0, dx));
    T.row.style.transform = `translateX(${d.toFixed(1)}px)`;
    const k = Math.min(1, -d / SWIPE_AT);
    T.swi?.style.setProperty('--sw', k.toFixed(3));
    if (k >= 1 && !T.armed) haptic?.('light');
    T.armed = k >= 1;
  }
  function touchEnd() {
    clearTimeout(T.timer);
    if (!T.on) return;
    T.on = false;
    if (T.dir !== 'h') return;
    T.dir = '';
    const row = T.row, from = row.style.transform;
    row.style.transform = '';
    if (!calm() && row.isConnected) swipeAnim = row.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3, .8, .3, 1)' });
    if (T.swi) T.swi.hidden = true;
    if (T.armed) startReply(msgOfRow(row));
  }
  // «Щелчок», который браузер присылает, когда палец после долгого нажатия отпустили, приходит в подложку меню, в само
  // сообщение или в пункт меню, оказавшийся под пальцем, — это не нажатие: меню остаётся, пункт не срабатывает. Щелчка
  // может и не быть (зависит от браузера) — тогда отметку снимает следующее касание экрана.
  document.addEventListener('click', (e) => {
    if (!T.pressed) return;
    T.pressed = false;
    if (e.target?.closest?.('#g-catch, #g-menu, #g-msgs .ux-g-msg')) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  document.addEventListener('touchstart', () => { T.pressed = false; }, { passive: true, capture: true });
  // правая кнопка мыши по сообщению — то же меню
  document.addEventListener('contextmenu', (e) => {
    const row = e.target?.closest?.('#g-msgs .ux-g-msg');
    if (!row || !talk(msgOfRow(row))) return;
    e.preventDefault();
    if (!menuFor || rowOf(menuFor) !== row) openMenu(row);
  });
  // Esc: сначала меню, потом цитата ответа (при открытом окне Esc — его)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !chatOpen() || $('#overlay .sheet')) return;
    if (closeMenu()) e.preventDefault();
    else if (S.gChat?.reply) { e.preventDefault(); S.gChat.reply = null; rbarSync(); }
  });

  // Ответ сервера (опрос, история, отправка) — в ленту и в разметку. sent — ответ на своё сообщение из очереди
  // (оно становится обычным, лента едет вниз).
  function applyChat(r, sent = null) {
    const C = S.gChat, mine = !!sent;
    if (!r || !C) return;
    const el = chatOpen() ? $('#g-msgs') : null;
    // открыто меню сообщения — лента не едет к новому (иначе меню закрывалось бы от каждого пришедшего): о новом — «вниз»
    const stick = !el || (pinned(el, C) && !menuFor);
    const empty = !C.msgs.length;
    let full = !C.loaded, fresh = [];
    if (r.reset) { C.msgs = r.msgs; C.more = !!r.more; C.last = r.last || 0; full = true; }
    else if (r.older) { const first = C.msgs[0]?.id || Infinity; C.msgs = [...r.msgs.filter((m) => m.id < first), ...C.msgs]; C.more = !!r.more; full = true; }
    else {
      fresh = r.msgs.filter((m) => m.id > C.last);
      C.msgs.push(...fresh);
      C.last = Math.max(C.last, r.last || 0);
      if (C.msgs.length > KEEP) { C.msgs = C.msgs.slice(-KEEP + 100); C.more = true; full = true; }
    }
    C.loaded = true;
    // кто в сети, объявление, заглушка — в каждом ответе ленты (кроме истории); заглушили или сняли — строка ввода другая
    let muteFlip = false;
    if (typeof r.last === 'number' && !r.older) {
      C.on = Array.isArray(r.on) ? r.on : [];
      C.pin = r.pin || null;
      if ('war' in r) C.war = r.war; // битва гильдий над лентой (только с частью «г» — иначе поля нет)
      const mute = r.mute || 0;
      muteFlip = (C.mute > now()) !== (mute > now());
      C.mute = mute;
    }
    // Удалённые сообщения и карточки вызовов, которые не стали боем (истёк, снят — сервер их убирает, 19.11.2026), из
    // данных уходят сразу, а на экране сначала гаснут на месте (fadeDrop); не видно или «меньше движения» — лента
    // собирается заново сразу. Уже гаснущие (ux-out: «Удалить» гасит сам) — тоже сразу.
    let fading = null;
    if (r.gone?.length) {
      const gone = new Set(r.gone);
      // у ответов на удалённое цитата становится «Сообщение удалено»
      let quotes = false;
      for (const m of C.msgs) if (m.re && !m.re.gone && gone.has(m.re.id)) { m.re = { id: m.re.id, gone: true }; quotes = true; }
      if (quotes || C.msgs.some((m) => gone.has(m.id))) {
        C.msgs = C.msgs.filter((m) => !gone.has(m.id));
        fading = el && !calm() ? [...gone].map((id) => el.querySelector(`.ux-g-msg[data-m="${id}"]:not(.ux-out)`)).filter(Boolean) : [];
        if (!fading.length) { fading = null; full = true; }
      }
    }
    // карточки вызовов, которые поменялись (кто встал, бой начался или кончился, вызов истёк) — в данные сразу, в
    // разметку — ниже; свой вызов или место в сборе 2 на 2 — ждём боя (и после перезапуска игры)
    if (typeof r.cu === 'number' && r.cu > (C.cu || 0)) C.cu = r.cu;
    const cards = [];
    for (const c of r.cards || []) {
      const m = C.msgs.find((x) => x.id === c.id);
      if (!m) continue;
      if (c.k === 'req') { m.req = c.req; cards.push(m); continue; } // просьба об осколках (guild-req.js)
      const { id, ...card } = c;
      m.duel = card;
      cards.push(m);
    }
    if (C.msgs.some((m) => (m.duel?.s === 'open' && m.duel.joined) || (m.duel?.s === 'draft' && m.duel.me))) board.startWait();
    // исходного, на которое отвечаем, в ленте больше нет (стёрли) — полоса ответа уходит: сервер такой ответ не примет
    if (C.reply && !C.msgs.some((m) => m.id === C.reply.id)) { C.reply = null; rbarSync(); }
    // Своё сообщение ждало ответа сервера (очередь): ответ пришёл — или оно вернулось опросом раньше ответа — пузырь
    // ожидания снимается. За новыми сообщениями ещё стоят свои ожидающие — лента собирается заново (редко): новое
    // встаёт выше них.
    const head = C.queue[0];
    const settled = sent ? (C.queue.includes(sent) ? sent : null)
      : head && fresh.some((m) => m.uid === S.me.id && (head.st ? m.st === head.st : !m.st && m.raw === head.raw)) ? head : null;
    if (settled) C.queue.splice(C.queue.indexOf(settled), 1);
    if (C.queue.length && fresh.length) full = true;
    if (fresh.length) C.hot = performance.now() + HOT_MS; // идёт разговор — опрос чаще
    // первая сверка после входа в чат: черта перед тем, что пришло, пока игрока не было
    const entered = C.enter && !r.older;
    if (entered) {
      C.enter = false;
      const news = r.seen > 0 ? C.msgs.find((m) => m.id > r.seen && m.uid !== S.me.id) : null;
      const id = news ? news.id : 0;
      if (id !== C.newId) { C.newId = id; full = true; }
    }
    // автор не из известного состава (только что вступил) — состав перечитывается один раз на автора
    const stranger = fresh.find((m) => m.uid !== S.me.id && !memberBy(m.uid) && !C.asked.has(m.uid));
    if (stranger) { C.asked.add(stranger.uid); reloadQuiet(); }
    if (!el) return;
    // стикер, который только что прислали, — его голос (история и первая сверка после входа в чат — молча)
    const heard = !entered && !r.reset && !r.older ? fresh.filter((m) => m.st && m.uid !== S.me.id && now() - m.at < 20e3).at(-1) : null;
    const theirs = fresh.filter((m) => m.uid !== S.me.id).length;
    if (full || (empty && fresh.length)) {
      const h = el.scrollHeight, top = el.scrollTop;
      beforePaint();
      el.innerHTML = listHtml(C);
      const line = entered && $('#g-new');
      if (r.older) el.scrollTop = top + el.scrollHeight - h;
      else if (line) el.scrollTop = Math.max(0, line.offsetTop - fadeOf(el) - 4);
      else if (stick || mine) toBottom(el);
      else el.scrollTop = top;
    } else if (fresh.length || settled) {
      // Своё сообщение из очереди принято, и кроме него нового нет — его пузырь остаётся на месте и становится обычным:
      // движение появления не обрывается (ответ сервера обычно приходит раньше, чем оно доиграло). Иначе пузырь
      // снимается, а новые встают в конец и «подъезжают» (своё, что уже стояло пузырём, — без движения).
      const row = settled ? el.querySelector(`.ux-g-msg[data-p="${settled.key}"]`) : null;
      const own = row && fresh.length === 1 && fresh[0].uid === S.me.id ? fresh[0] : null;
      if (own) settleRow(el, row, settled, own);
      else {
        if (settled) el.querySelectorAll(`[data-p="${settled.key}"]`).forEach((n) => n.remove());
        el.insertAdjacentHTML('beforeend', fresh.map((m) => msgHtml(m, C.msgs[C.msgs.indexOf(m) - 1], C, !(settled && m.uid === S.me.id))).join(''));
      }
      if (stick || mine) glide(el, C);
      else if (theirs) { C.below += theirs; showDown(C); }
    }
    for (const m of cards) patchCard(el, m);
    if (fading && !full) fadeDrop(el, C, fading);
    pinSync();
    warSync();
    annSync();
    qlSync();
    if (muteFlip) render(true);
    if (heard && !document.hidden) stPlay(el.querySelector(`.ux-g-msg[data-m="${heard.id}"] .ux-g-st img`), heard.st);
    board.tick(); // секунды в карточках открытых вызовов
    if (!C.glide) C.fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (C.below && C.fromBottom < 48) { C.below = 0; showDown(C); }
    zeroUnread();
  }
  // Ушедшие сообщения гаснут (ux-out — то же движение, что у «Удалить»), потом лента собирается заново уже без них: у
  // соседей встают на место ава и ник, черта дня. Пересобрали раньше (опрос, отправка) — делать нечего. Что было выше
  // видимой части, сдвигает прокрутку на свою высоту — лента под пальцем стоит.
  function fadeDrop(el, C, nodes) {
    nodes.forEach((n) => n.classList.add('ux-out'));
    setTimeout(() => {
      if (S.gChat !== C || !el.isConnected || !nodes.some((n) => n.isConnected)) return;
      const stick = pinned(el, C), top = el.scrollTop, box = el.getBoundingClientRect().top;
      const above = nodes.reduce((s, n) => s + (n.isConnected && n.getBoundingClientRect().bottom <= box ? n.offsetHeight : 0), 0);
      beforePaint();
      el.innerHTML = listHtml(C);
      if (stick) toBottom(el); else el.scrollTop = Math.max(0, top - above);
      pinSync();
      board.tick();
      if (!C.glide) C.fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    }, 170);
  }
  // Пузырь ожидания становится обычным сообщением на том же месте: номер, время и текст — как принял сервер (текст
  // мог измениться: слова из фильтра закрываются звёздочками); нажатие по нему теперь открывает меню сообщения.
  function settleRow(el, row, item, m) {
    el.querySelectorAll(`.ux-g-day[data-p="${item.key}"]`).forEach((n) => { n.classList.remove('ux-wait'); n.removeAttribute('data-p'); });
    row.classList.remove('ux-wait');
    row.removeAttribute('data-p');
    row.dataset.m = m.id;
    if (item.st) { // стикер: нажатие по нему — голос и меню сообщения
      const box = row.querySelector('.ux-g-st'), tm = box?.querySelector('small'), time = timeOf(m.at);
      if (box) { box.dataset.a = 'gStk'; box.dataset.id = m.id; box.dataset.e = m.st; }
      if (tm && tm.dataset.t !== time) { tm.dataset.t = time; tm.textContent = time; }
      return;
    }
    const bub = row.querySelector('.ux-g-bub'), txt = row.querySelector('.ux-g-txt'), tm = row.querySelector('small'), time = timeOf(m.at);
    bub.dataset.a = 'gMsg';
    bub.dataset.id = m.id;
    if (txt.textContent !== m.raw) txt.textContent = m.raw;
    if (tm.dataset.t !== time) { tm.dataset.t = time; tm.textContent = time; }
  }
  // Своё сообщение — в ленту сразу, не дожидаясь сервера: пузырь ожидания в конце ленты и в очередь на отправку.
  // st — стикер (id эмоции): уходит той же очередью. Отвечаем на сообщение (C.reply) — уходит с цитатой, полоса ответа снимается.
  function enqueue(C, text, st = null) {
    const re = C.reply;
    const item = { id: 0, tmp: true, key: ++pendKey, uid: S.me.id, nick: S.me.nick, at: now(), raw: st ? '' : text, ...(st ? { st } : {}), ...(re ? { re } : {}) };
    if (re) { C.reply = null; rbarSync(); }
    const prev = C.queue[C.queue.length - 1] || C.msgs[C.msgs.length - 1];
    C.queue.push(item);
    C.hot = performance.now() + HOT_MS;
    haptic?.('soft');
    const el = chatOpen() ? $('#g-msgs') : null;
    if (el && C.loaded) {
      if (!prev) el.innerHTML = listHtml(C); // пустой чат: вместо «пока тихо»
      else el.insertAdjacentHTML('beforeend', msgHtml(item, prev, C, true));
      glide(el, C);
      if (C.below) { C.below = 0; showDown(C); }
    }
    pump(C);
  }
  // Очередь уходит по одному сообщению, не чаще, чем принимает сервер. Отказ (частота, связь): это сообщение и всё,
  // что ждало за ним, снимается из ленты, а текст возвращается в поле ввода — ничего не пропадает.
  async function pump(C) {
    if (C.sending || !C.queue.length) return;
    C.sending = true;
    const item = C.queue[0];
    try {
      const wait = C.sentAt + GAP_MS - performance.now();
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
      if (S.gChat !== C) C.queue.length = 0; // вышел из гильдии, пока сообщение ждало
      else if (C.queue[0] === item) { // иначе оно уже пришло опросом — берём следующее
        const since = C.loaded ? C.last : 0;
        const r = await api('guild/say', { ...(item.st ? { sticker: item.st } : { text: item.raw }), ...(item.re ? { re: item.re.id } : {}), since, cu: C.cu || 0 });
        C.sentAt = performance.now();
        if (S.gChat === C) applyChat(r, item);
      }
    } catch {
      const at = C.queue.indexOf(item);
      const lost = at < 0 ? [] : C.queue.splice(at);
      const el = S.gChat === C && chatOpen() ? $('#g-msgs') : null;
      if (el && C.loaded) {
        if (!C.msgs.length && !C.queue.length) el.innerHTML = listHtml(C);
        else for (const x of lost) el.querySelectorAll(`[data-p="${x.key}"]`).forEach((n) => n.remove());
      }
      const inp = $('#g-say'), text = lost.filter((x) => !x.st).map((x) => x.raw).join(' '); // стикер в поле не вернуть — он просто снимается
      if (inp && text) { inp.value = inp.value.trim() ? `${text} ${inp.value}` : text; S.gDraft = inp.value; fitSay(); syncSay(); }
      else if (text && S.gChat === C) S.gDraft = S.gDraft ? `${text} ${S.gDraft}` : text; // чат не на экране — в черновик
      // цитата — обратно в полосу ответа, если исходное ещё в ленте
      const re = lost[0]?.re;
      if (re && S.gChat === C && !C.reply && C.msgs.some((m) => m.id === re.id)) { C.reply = re; rbarSync(); }
    } finally { C.sending = false; }
    if (S.gChat === C && C.queue.length) pump(C);
  }

  async function poll() {
    const C = chat();
    if (!C || C.busy) return;
    C.busy = true;
    try {
      applyChat(await api('guild/chat', C.loaded ? { since: C.last, cu: C.cu || 0 } : {}, { silent: true }));
    } catch {
      // опрос не прошёл: исключили, гильдию распустили или пропала связь — спрашиваем страницу гильдии, чат ждёт
      C.wait = now() + 10e3;
      reloadQuiet();
    } finally { C.busy = false; }
  }
  // Страница гильдии заново, тихо: состав (авы и роли в чате) и «ты ещё в гильдии?». В чате — без перерисовки:
  // обновляются шапка, вкладки (число заявок) и лента, набранное и прокрутка остаются. redraw — вкладку открыли с
  // прежними данными (guildPage): «Участники», «Журнал» и экран без гильдии перерисовываются, если что-то изменилось.
  async function reloadQuiet(redraw = false) {
    if (S.gQuiet) return;
    S.gQuiet = true;
    try {
      const old = S.guild?.guild, was = old?.id, before = redraw ? JSON.stringify(S.guild) : '';
      const r = await api('guild', {}, { silent: true });
      if (!r?.view || !S.guild) return;
      S.guild = r.view;
      pickTab();
      if (S.tab !== 'guild') return;
      const g = r.view.guild;
      if (was && g?.id !== was) { toast($t('Ты больше не в этой гильдии')); render(); return; }
      const el = chatOpen() ? $('#g-msgs') : null, C = S.gChat, mini = $('.ux-g-mini');
      if (!el) { if (redraw && JSON.stringify(r.view) !== before) render(); return; }
      // в чате меняется только то, что изменилось: шапка и лента не пересобираются зря (иначе они заново «появлялись»
      // бы посреди появления страницы, а у новых сообщений обрывалось бы движение)
      if (mini && g && (!old || miniHtml(g) !== miniHtml(old))) mini.outerHTML = miniHtml(g);
      syncBadges();
      if (C?.loaded && g && (!old || faces(g) !== faces(old))) { const stick = pinned(el, C), top = el.scrollTop; beforePaint(); el.innerHTML = listHtml(C); board.tick(); if (stick) toBottom(el); else el.scrollTop = top; }
    } catch {
      // страница гильдии не отдалась: связь пропала или гильдии игроку закрыли (закрытый тест, server/game/beta.js) —
      // сверяем профиль; закрыли — вкладки больше нет, render уводит на арену
      try { await api('me', {}, { silent: true }); if (S.me?.features?.guild === false && S.tab === 'guild') render(); } catch {}
    } finally { S.gQuiet = false; }
  }
  // Игру свернули (в Telegram страница при этом остаётся «видимой» — событие deactivated) или спрятали вкладку: чат не
  // опрашивается, сообщения не считаются прочитанными. Вернулись позже чем через 15 с — как вход в чат заново: перед
  // тем, что пришло за это время, встаёт черта «новые сообщения».
  let away = 0;
  function setAway(on) {
    if (on) { if (!away) away = Date.now(); return; }
    const was = away, C = S.gChat;
    away = 0;
    if (!was || !C?.shown || !chatOpen()) return;
    if (Date.now() - was > 15e3) C.enter = true;
    poll();
  }
  document.addEventListener('visibilitychange', () => setAway(document.hidden));
  tg?.onEvent?.('deactivated', () => setAway(true));
  tg?.onEvent?.('activated', () => setAway(false));
  // Опрос: такт — 1,5 с. Идёт разговор (кто-то писал в последние 20 с) — каждый такт; обычно — через такт (3 с);
  // игрок не трогает экран — раз в шесть тактов (9 с).
  let pollN = 0;
  setInterval(() => {
    const C = S.gChat;
    if (!chatOpen() || !C?.shown || away || document.hidden || S.battle || now() < C.wait) return;
    pollN += 1;
    const every = idle?.() ? 6 : C.hot > performance.now() ? 1 : 2;
    if (pollN % every) return;
    poll();
  }, TICK_MS);

  // После каждой перерисовки страницы (render в app.js): чат занимает всю высоту страницы — лента со своей прокруткой,
  // строка ввода внизу; лента встаёт туда, где была (или к последнему сообщению), и сразу сверяется с сервером.
  // своя гифка в шапке «Состава»: при «меньше движения» и в .lite — первый кадр (canvas), а не вечная анимация
  function stillGif(scope = '#content') {
    const img = $(`${scope} .ux-gm-art.gif`);
    if (!img || !calm()) return;
    const go = () => {
      try { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); c.className = 'ux-gm-art'; img.replaceWith(c); } catch {}
    };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
  }
  function afterRender() {
    stillGif();
    glArm(); // обратный отсчёт паузы на экране без гильдии
    const c = $('#content'), el = chatOpen() ? $('#g-msgs') : null;
    c?.classList.toggle('ux-g-chatc', !!el);
    // меню сообщения и жест остались в прежней разметке
    menuFor = null;
    swipeAnim = null;
    clearTimeout(T.timer);
    T.on = false;
    const C = el ? chat() : S.gChat;
    watchSize(el);
    board.afterRender(); // доска обмена (что стоит в её части) и секунды в карточках вызовов
    if (!el) { if (C) { C.shown = false; C.stk = false; } pinOff(); return; }
    pinSync();
    if (G().chat?.stickers) { emoteLoad?.(); emoLiveLoad?.(); } // голоса и ролики стикеров — заранее (загрузка один раз)
    el.addEventListener('scroll', onScroll, { passive: true });
    // долгое нажатие — меню сообщения, смахивание влево — ответ (28.11.2026)
    el.addEventListener('touchstart', touchStart, { passive: true });
    el.addEventListener('touchmove', touchMove, { passive: false });
    el.addEventListener('touchend', touchEnd, { passive: true });
    el.addEventListener('touchcancel', touchEnd, { passive: true });
    fitSay(); // черновик в несколько строк — поле сразу своей высоты
    qlSync();
    C.glide = 0;
    if (!C.shown) { C.shown = true; C.enter = true; C.below = 0; C.fromBottom = 0; } // лента уже собрана в chatHtml
    if (C.fromBottom > 48) el.scrollTop = el.scrollHeight - el.clientHeight - C.fromBottom; else toBottom(el);
    showDown(C);
    zeroUnread();
    if (!away && now() >= C.wait) poll();
  }
  // Enter в поле — как кнопка рядом; набранное в чате помнится; нажатие на «Отправить» не снимает курсор с поля
  // (клавиатура телефона остаётся открытой)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const act = { 'g-say': 'gSay', gq: 'gSearch', 'g-inv-q': 'gInvFind' }[e.target?.id];
    if (act) { e.preventDefault(); Promise.resolve(handlers[act]({})).catch(() => {}); }
  });
  document.addEventListener('input', (e) => {
    if (e.target?.id === 'g-say') { S.gDraft = e.target.value; fitSay(); syncSay(); }
    if (e.target?.id === 'gq') { clearTimeout(gqTimer); gqTimer = setTimeout(searchNow, 300); } // поиск гильдии при наборе
    // кого позвать в гильдию (22.11.2026): при наборе — через 0,3 с после последней буквы; стёрли всё — снова друзья и свободные
    if (e.target?.id === 'g-inv-q') { const v = e.target.value; clearTimeout(giTimer); giTimer = setTimeout(() => invFind(v), v.trim() ? 300 : 0); }
    if (e.target?.id === 'g-name' || e.target?.id === 'g-about') formSync(); // окно «Настройки гильдии»
  });
  document.addEventListener('change', (e) => { if (e.target?.id === 'g-min') formSync(); });
  // клавиатура телефона, которая вместо нажатия Enter вставляет перенос строки (набор с подсказками), — тоже отправка
  document.addEventListener('beforeinput', (e) => {
    if (e.target?.id !== 'g-say' || (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph')) return;
    e.preventDefault();
    Promise.resolve(handlers.gSay({})).catch(() => {});
  });
  // «Отправить», ник из подсказки и фраза не снимают курсор с поля (клавиатура остаётся открытой)
  document.addEventListener('mousedown', (e) => { if (e.target?.closest?.('[data-a="gSay"], [data-a="gAt"], [data-a="gQuick"], [data-a="gReplyX"]')) e.preventDefault(); });
  // курсор в поле ввода — лоток стикеров закрывается (вместе с клавиатурой он не нужен); подсказки @ника — по курсору
  document.addEventListener('focusin', (e) => { if (e.target?.id !== 'g-say') return; closeMenu(); if (S.gChat?.stk) setTray(false); qlSync(); });
  document.addEventListener('focusout', (e) => { if (e.target?.id === 'g-say') setTimeout(qlSync, 0); });

  // ---------- окна ----------
  // Создание и настройки — одна форма. То, что уже набрано, помнится в S.gForm, пока игрок выбирает значок.
  // Оформление 19.11.2026 (хозяин игры прислал снимок «Настроек гильдии»: «оформи эту страницу и в нано банане нарисуй
  // значки»): заголовок — как у листа Испытаний; сверху живой предпросмотр — значок, название и строка «ур. · места · кто
  // вступает», как гильдию увидят в списке; ниже блоки: «Название и значок» (счётчик букв; символ — восемь нарисованных щитов
  // в выбранном цвете, цвет — ряд кружков), «Кто может вступить» (три двери: открыта — постучать — заперта, под ними — что это
  // значит; порог трофеев), «Описание» (счётчик), «Шапка гильдии», «Опасно». Выбор значка и двери и набор текста окно не
  // перерисовывают (formSync правит на месте: картинки щитов не мигают, прокрутка стоит). «Сохранить» горит, только когда
  // что-то поменяли (S.gForm0 — снимок при открытии); цена смены названия — под полем и на кнопке, только если название
  // поменяли.
  const NAME_MAX = 16;
  const ENTRY_IC = { open: 'door-open', request: 'door-knock', closed: 'door-lock' };
  const entryTile = (e) => ({ open: $t('Открытая'), request: $t('По заявке'), closed: $t('Закрытая') }[e] || '');
  const entryHint = (e) => ({ open: $t('Вступает любой, кто проходит порог.'), request: $t('Игрок подаёт заявку, решают глава и заместители.'), closed: $t('Никто не вступает, пока не откроешь снова.') }[e] || '');
  const shapeName = (s) => ({ star: $t('Звезда'), heart: $t('Сердце'), crown: $t('Корона'), moon: $t('Луна'), flame: $t('Пламя'), bolt: $t('Молния'), flower: $t('Цветок'), gem: $t('Кристалл') }[s] || s);
  const colorName = (c) => ({ pink: $t('Розовый'), violet: $t('Сиреневый'), blue: $t('Синий'), teal: $t('Бирюзовый'), green: $t('Зелёный'), gold: $t('Золотой'), orange: $t('Оранжевый'), red: $t('Красный') }[c] || c);
  // гильдия для строки предпросмотра: своя — с тем, что выбрано в окне; новая — 1-й уровень, один участник
  const formGuild = () => { const F = S.gForm, g = S.guild?.guild; return F.mode === 'create' || !g ? { level: 1, count: 1, max: G().max || 12, entry: F.entry, minTrophies: F.min } : { ...g, entry: F.entry, minTrophies: F.min }; };
  const formKey = (F) => JSON.stringify([F.name.trim(), F.about.trim(), F.emblem, F.entry, F.min]);
  const formRenamed = () => { const F = S.gForm, g = S.guild?.guild; return F.mode !== 'create' && !!g && F.name.trim() !== g.name; };
  // Название — как на сервере (cleanName: NICK_RE после чистки пробелов; слова из BAD сервер не пустит сам): пока набирают —
  // сколько не хватает, какие знаки нельзя, свободно ли имя (поиск guild/list через 0,4 с после последней буквы; занятость
  // помнится в S.gNameFree / S.gNameTaken — последнее проверенное). «Новая гильдия» (19.11.2026, «и эту страницу задизайни
  // получше»): плашка «Ты станешь главой», шаги 1–2–3 (у первого — галочка, когда имя подходит), готовые фразы для описания,
  // у кнопки — сколько искр останется (или сколько не хватает), «Создать» горит, только когда имя подходит и искр хватает;
  // после создания — сцена «Гильдия основана!» (foundedSheet) с «Пригласить друзей».
  const NAME_OK = /^[\p{L}\p{N}_ .-]{3,16}$/u;
  const normName = (s) => String(s || '').trim().replace(/\s+/g, ' ');
  function nameState(F) {
    const g = S.guild?.guild, n = normName(F.name), low = n.toLowerCase();
    if (F.mode !== 'create' && g && n === g.name) return { k: 'same' };
    if (!n) return { k: 'empty' };
    if (n.length < 3) return { k: 'short', left: 3 - n.length };
    if (!NAME_OK.test(n)) return { k: 'chars' };
    if (S.gNameTaken === low) return { k: 'taken' };
    if (S.gNameFree === low) return { k: 'free' };
    return { k: 'check' };
  }
  const nameMsg = (ns) => ({
    empty: [$t('3–16 символов: буквы, цифры, пробел, _ . -'), ''],
    short: [ns.left ? `${$t('ещё {0} {1}', ns.left, plural(ns.left, 'символ', 'символа', 'символов'))}` : '', 'warn'],
    chars: [$t('Можно только буквы, цифры, пробел и _ . -'), 'no'],
    check: [$t('Проверяю, свободно ли имя…'), ''],
    taken: [$t('Гильдия с таким именем уже есть'), 'no'],
    free: [$t('Имя свободно'), 'ok'],
  }[ns.k] || ['', '']);
  const NAME_BAD = ['empty', 'short', 'chars', 'taken'];
  let nameT = 0;
  function nameCheckSoon() {
    clearTimeout(nameT);
    nameT = setTimeout(async () => {
      const F = S.gForm;
      if (!F || nameState(F).k !== 'check') return;
      const n = normName(F.name), low = n.toLowerCase();
      let list;
      try { list = (await api('guild/list', { q: n })).list || []; } catch { return; }
      const mine = S.guild?.guild?.id;
      if (list.some((x) => String(x.name).toLowerCase() === low && x.id !== mine)) S.gNameTaken = low; else S.gNameFree = low;
      formSync();
    }, 400);
  }
  const ABOUT_TIPS = () => [$t('Играем каждый день'), $t('Ищем активных на битвы'), $t('Помогаем новичкам осколками'), $t('Общаемся и дружим')];
  function formHtml() {
    const F = S.gForm, cfg = G(), create = F.mode === 'create', g = S.guild?.guild;
    const [shape, color] = F.emblem.split(':');
    const lead = create || g?.role === 'leader';
    const isl = S.roster.islands || [];
    const gold = !create && cfg.title && g?.level >= cfg.title.level;
    const dirty = create || formKey(F) !== S.gForm0, renamed = formRenamed();
    const cost = `${fmt(cfg.renameCost)} ${ICON.sparkN(cfg.renameCost)}`;
    const ns = nameState(F), nm = nameMsg(ns), iskry = S.me?.iskry || 0, poor = create && iskry < cfg.createCost;
    const off = create ? poor || NAME_BAD.includes(ns.k) : !dirty || NAME_BAD.includes(ns.k);
    if (ns.k === 'check') nameCheckSoon();
    const step = (n, ok, id) => (create ? `<i class="ux-gs-step${ok ? ' ok' : ''}"${id ? ` id="${id}"` : ''}>${ok ? '✓' : n}</i>` : '');
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${create ? $t('Новая гильдия') : $t('Настройки гильдии')}</h2>${create ? `<span class="qt-hsub">${ICG('crown-tiara')}<span><b>${$t('Ты станешь главой')}</b><small>${$t('до {0} игроков · растёт до {1}-го уровня', cfg.max || 12, (cfg.levels || []).length || 10)}</small></span></span>` : ''}</div>
      <div class="ux-gs-pv${create ? ' new' : ''}"><i class="ux-gs-pvtag">${$t('так увидят другие')}</i><i class="ux-g-em xl${gold ? ' gold' : ''}" id="g-pv-em">${emblemHtml(F.emblem)}</i>
        <span class="grow"><b id="g-pv-name"${F.name.trim() ? '' : ' class="ph"'}>${esc(F.name.trim()) || $t('Название гильдии')}</b><small id="g-pv-meta">${metaLine(formGuild())}</small></span></div>
      <div class="ux-g-form ux-gs">
        <section class="ux-w-rb ux-gs-b"><h4>${step(1, ns.k === 'free', 'g-step1')}${lead ? $t('Название и значок') : $t('Название')}</h4>
          <div class="ux-gs-name"><input class="field" id="g-name" maxlength="${NAME_MAX}" autocomplete="off" placeholder="${$t('3–16 символов')}" value="${esc(F.name)}" ${lead ? '' : 'disabled'}><small id="g-name-n">${F.name.length}/${NAME_MAX}</small></div>
          <small class="ux-gs-nmsg ${nm[1]}" id="g-name-msg"${nm[0] ? '' : ' hidden'}>${nm[0]}</small>
          ${!create && lead ? `<small class="ux-gs-cost" id="g-rename"${renamed ? '' : ' hidden'}>${$t('Смена названия — {0} {1}.', fmt(cfg.renameCost), plural(cfg.renameCost, 'искра', 'искры', 'искр'))}</small>` : ''}
          ${lead ? `<div class="ux-gs-lab">${$t('Символ')}</div>
            <div class="ux-gs-shapes">${cfg.emblem.shapes.map((s) => `<button class="${s === shape ? 'on' : ''}" data-a="gShape" data-s="${s}" aria-label="${esc(shapeName(s))}">${emblemHtml(`${s}:${color}`)}</button>`).join('')}</div>
            <div class="ux-gs-lab">${$t('Цвет')}</div>
            <div class="ux-gs-colors">${cfg.emblem.colors.map((c) => `<button class="${c === color ? 'on' : ''}" data-a="gColor" data-c="${c}" aria-label="${esc(colorName(c))}" style="--c:${(COLORS[c] || COLORS.violet)[0]};--d:${(COLORS[c] || COLORS.violet)[1]}"><i></i></button>`).join('')}</div>`
          : `<p class="ux-gs-note">${$t('Название и значок меняет глава.')}</p>`}
        </section>
        <section class="ux-w-rb ux-gs-b"><h4>${step(2)}${$t('Кто может вступить')}</h4>
          <div class="ux-gs-entry">${cfg.entries.map((e) => `<button class="${e === F.entry ? 'on' : ''}" data-a="gEntry" data-e="${e}">${ICG(ENTRY_IC[e] || 'door-lock')}<b>${entryTile(e)}</b></button>`).join('')}</div>
          <p class="ux-gs-hint" id="g-entry-hint">${entryHint(F.entry)}</p>
          <label class="ux-gs-lab" for="g-min">${$t('Порог трофеев')}</label>
          <div class="ux-gs-min">${ICG('trophy')}<select class="field" id="g-min">${isl.map((x) => `<option value="${x.from}" ${x.from === F.min ? 'selected' : ''}>${x.from ? `${$t('от {0} · {1}', fmt(x.from), esc(x.name))}` : $t('без порога')}</option>`).join('')}</select></div>
        </section>
        <section class="ux-w-rb ux-gs-b"><h4>${step(3)}${$t('Описание')}${create ? ` <small class="ux-gs-opt">${$t('необязательно')}</small>` : ''}</h4>
          <div class="ux-gs-about"><textarea class="field" id="g-about" rows="3" maxlength="${cfg.aboutMax}" placeholder="${$t('Пара слов о гильдии')}">${esc(F.about)}</textarea><small id="g-about-n">${F.about.length}/${cfg.aboutMax}</small></div>
          <div class="ux-gs-tips">${ABOUT_TIPS().map((t) => `<button type="button" class="ux-gs-tip" data-a="gAboutTip" data-t="${esc(t)}"${F.about.includes(t) ? ' hidden' : ''}>+ ${esc(t)}</button>`).join('')}</div>
        </section>
        ${create ? '' : `<section class="ux-w-rb ux-gs-b">${artSection()}</section>`}
        ${!create && lead ? `<div class="ux-gm-dz"><h4>${$t('Опасно')}</h4><button class="btn ux-gm-dbtn" data-a="gDisbandAsk">${EXIT}<span>${$t('Распустить гильдию')}</span></button></div>` : ''}
      </div>
      <div class="ux-gm-save">${create ? `<small class="ux-gs-bal${poor ? ' no' : ''}">${poor ? `${$t('Не хватает {0}', fmt(cfg.createCost - iskry))} ${ICON.sparkN(cfg.createCost - iskry)}` : `${$t('У тебя {0}', fmt(iskry))} ${ICON.sparkN(iskry)} · ${$t('после создания останется {0}', fmt(iskry - cfg.createCost))} ${ICON.sparkN(iskry - cfg.createCost)}`}</small>` : ''}<button class="btn primary block ux-g-go" data-a="gSubmit"${off ? ' disabled' : ''}><span>${create ? $t('Создать гильдию') : $t('Сохранить')}</span>${create ? `<small>${fmt(cfg.createCost)} ${ICON.sparkN(cfg.createCost)}</small>` : lead ? `<small id="g-save-cost"${renamed ? '' : ' hidden'}>${cost}</small>` : ''}</button></div>`;
  }
  // выбранное и набранное — на месте, без перерисовки окна
  function formSync() {
    const F = S.gForm;
    if (!F || !$('#overlay .ux-gs')) return;
    readForm();
    const cfg = G(), [shape, color] = F.emblem.split(':');
    const setSrc = (img, src) => { if (img && img.getAttribute('src') !== src) img.setAttribute('src', src); };
    setSrc($('#g-pv-em img'), emblemSrc(F.emblem));
    const nm = $('#g-pv-name');
    if (nm) { nm.textContent = F.name.trim() || $t('Название гильдии'); nm.classList.toggle('ph', !F.name.trim()); }
    const meta = $('#g-pv-meta');
    if (meta) meta.innerHTML = metaLine(formGuild());
    document.querySelectorAll('#overlay [data-a="gShape"]').forEach((b) => { b.classList.toggle('on', b.dataset.s === shape); setSrc(b.querySelector('img'), emblemSrc(`${b.dataset.s}:${color}`)); });
    document.querySelectorAll('#overlay [data-a="gColor"]').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    document.querySelectorAll('#overlay [data-a="gEntry"]').forEach((b) => b.classList.toggle('on', b.dataset.e === F.entry));
    const hint = $('#g-entry-hint');
    if (hint) hint.textContent = entryHint(F.entry);
    const nn = $('#g-name-n'), an = $('#g-about-n');
    if (nn) nn.textContent = `${F.name.length}/${NAME_MAX}`;
    if (an) an.textContent = `${F.about.length}/${cfg.aboutMax}`;
    const renamed = formRenamed();
    for (const el of [$('#g-rename'), $('#g-save-cost')]) if (el) el.hidden = !renamed;
    const ns = nameState(F), nmsg = nameMsg(ns), msg = $('#g-name-msg');
    if (msg) { msg.textContent = nmsg[0]; msg.className = `ux-gs-nmsg ${nmsg[1]}`; msg.hidden = !nmsg[0]; }
    const st1 = $('#g-step1');
    if (st1) { st1.classList.toggle('ok', ns.k === 'free'); st1.textContent = ns.k === 'free' ? '✓' : '1'; }
    document.querySelectorAll('#overlay [data-a="gAboutTip"]').forEach((b) => { b.hidden = F.about.includes(b.dataset.t); });
    if (ns.k === 'check') nameCheckSoon();
    const sv = $('#overlay [data-a="gSubmit"]');
    if (sv) sv.disabled = F.mode === 'create' ? (S.me?.iskry || 0) < cfg.createCost || NAME_BAD.includes(ns.k) : formKey(F) === S.gForm0 || NAME_BAD.includes(ns.k);
  }
  // Своя шапка гильдии в «Настройках» (разбор «Состава», п. 1): что стоит сейчас (зал или своя картинка / гифка), «Загрузить
  // картинку или гиф» (файл до 4 МБ — base64 в guild/art) и «Убрать»; видят только участники гильдии
  function artSection() {
    const a = S.guild?.guild?.art;
    return `<h4>${$t('Шапка гильдии')}</h4>
      <div class="ux-gm-artbox"><span class="ux-gm-artpv"${a ? '' : ' style="background-image:url(/visuals/guild-hall.webp?v=1)"'}>${a ? `<img src="${esc(a.url)}" alt="">` : ''}</span>
        <span class="grow"><b>${a ? (a.gif ? $t('Своя гифка') : $t('Своя картинка')) : $t('Зал гильдии')}</b><small>${$t('JPG, PNG, WebP или GIF до 4 МБ · видят все, кто откроет гильдию')}</small></span></div>
      <div class="ux-gm-artbtns"><label class="btn ux-gm-up">${ICG('picture')}<span>${a ? $t('Заменить') : $t('Загрузить картинку или гиф')}</span><input type="file" id="g-art" accept="image/png,image/jpeg,image/webp,image/gif" hidden></label>${a ? `<button class="btn" data-a="gArtOff">${$t('Убрать')}</button>` : ''}</div>`;
  }
  // «Гильдия основана!» — сразу после создания: значок крупно (разовое появление и вспышка — fx.celebrate), кто ты теперь и
  // «Пригласить друзей» (то же окно, что «Пригласить в гильдию» в «Составе») или «К гильдии»
  function foundedSheet() {
    const g = S.guild?.guild;
    if (!g) return;
    openSheet(`<div class="ux-gn-done"><div class="ux-gn-crest">${emG(g, 'xl')}</div>
      <h2>${$t('Гильдия основана!')}</h2>
      <p>${$t('«{0}» — твоя гильдия, а ты в ней глава. Позови друзей: вместе гильдия растёт быстрее.', esc(g.name))}</p>
      <button class="btn primary block ux-g-go" data-a="gInvite">${$t('Пригласить друзей')}</button>
      <button class="btn block ux-g-go" data-a="closeSheet">${$t('К гильдии')}</button></div>`);
    $('#overlay .sheet')?.classList.add('ux-gn-sh');
    if (!calm()) ctx.celebrate?.('#c27bff');
  }
  // окно формы гильдии (создание и «Настройки»): крестик 40 px (qt-sh), выбор файла шапки — своим обработчиком
  function openForm() {
    openSheet(formHtml());
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-gm-fsh', 'ux-gs-sh');
    const inp = $('#g-art');
    if (!inp || inp._on) return;
    inp._on = true;
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0];
      if (!f) return;
      if (f.size > 4 * 1048576) { toast($t('Файл больше 4 МБ')); return; }
      if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { toast($t('Подойдёт картинка JPG, PNG, WebP или гифка')); return; }
      const data = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(f); }).catch(() => null);
      if (!data) return;
      readForm();
      try { setView(await api('guild/art', { data })); toast($t('Шапка гильдии обновлена')); openForm(); refresh(); } catch {}
    });
  }
  // набранное в полях — в S.gForm (перед перерисовкой окна и перед отправкой)
  function readForm() {
    const F = S.gForm;
    if (!F) return;
    const n = $('#g-name'), a = $('#g-about'), m = $('#g-min');
    if (n) F.name = n.value;
    if (a) F.about = a.value;
    if (m) F.min = Number(m.value) || 0;
  }

  // Карточка гильдии (чужой — из списка, «Подходит тебе», друзей, «Лидеров»). 19.11.2026 (хозяин игры: «давай это окно сделаем
  // лучше и красивее и оставим шапку», «шапку я имею ввиду которая загружается и стоит как гиф»): сверху — шапка гильдии, как в
  // «Составе»: своя картинка или гифка (при «меньше движения» — первый кадр, stillGif), без неё — зал гильдии; на ней значок,
  // название и «ур. · места · кто вступает»; крестик 40 px поверх шапки; под ней
  // описание — цитатой от главы; четыре плитки — кто заходит, победы в битвах, средние трофеи состава, порог трофеев «ты проходишь /
  // нужно ещё N» (то, чего нет в строке шапки); твои друзья в составе; сообщение главе (гильдия по заявке); участники — по
  // трофеям, от большего к меньшему (25.11.2026, хозяин игры: «в гильдиях над чтоб участники шли по количеству трофеев от
  // большого к меньшему»; до этого первыми шли глава и заместители, потом кто в сети), у друга метка, трофеи и остров, когда
  // заходил (вклад недели чужому ни к чему); «Вступить» — закреплённой полосой внизу с подсказкой, что будет после нажатия (или
  // почему нельзя).
  const cardRow = (p) => {
    const on = isOn(p), isl = S.roster.islands?.[p.island]?.name;
    return `<div class="ux-gc-m" data-a="playerOpen" data-id="${p.id}">
      <div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}${on ? '<i class="ux-gc-dot" aria-hidden="true"></i>' : ''}</div>
      <div class="grow"><div class="ux-g-nick"><span class="${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</span>${roleChip(p.role)}${p.friend ? `<i class="ux-gc-fr">${$t('друг')}</i>` : ''}</div>
        <small>${fmt(p.trophies)} ${trophySm}${isl ? ` · ${esc(isl)}` : ''}</small></div>
      <small class="ux-g-seen ${on ? 'on' : ''}">${seenText(p.lastSeen)}</small></div>`;
  };
  function gCardHtml(g) { // cardHtml занято — карта тянки из app.js
    const cfg = G(), my = S.me?.trophies || 0;
    // трофеи поровну — прежний порядок: глава и заместители, потом кто в сети и кто заходил недавно
    const ms = [...g.members].sort((a, b) => (b.trophies || 0) - (a.trophies || 0) || (ROLE_RANK[a.role] ?? 3) - (ROLE_RANK[b.role] ?? 3) || Number(isOn(b)) - Number(isOn(a)) || (b.lastSeen || 0) - (a.lastSeen || 0));
    const lead = g.members.find((p) => p.role === 'leader');
    const onN = g.members.filter(isOn).length, dayN = g.members.filter((p) => now() - (p.lastSeen || 0) < 86400e3).length;
    const w = g.wr || {}, wars = (w.w || 0) + (w.l || 0) + (w.d || 0);
    const avg = g.members.length ? Math.round(g.members.reduce((t, p) => t + (p.trophies || 0), 0) / g.members.length) : 0;
    const min = g.minTrophies || 0, fit = my >= min;
    const tile = (ic, b, s, cls = '') => `<div${cls ? ` class="${cls}"` : ''}>${ICG(ic)}<span><b>${b}</b><small>${s}</small></span></div>`;
    const tiles = [
      onN ? tile('friends', `${onN}`, $t('в сети сейчас'), 'on') : tile('friends', `${dayN}`, dayN ? $t('заходили за сутки') : $t('за сутки никто не заходил')),
      tile('swords', wars ? $t('{0} из {1}', w.w || 0, wars) : '—', wars ? $t('побед в битвах') : $t('битв ещё не было')),
      tile('trophy', fmt(avg), $t('трофеев в среднем')),
      tile('medal', min ? $t('от {0}', fmt(min)) : $t('без порога'), g.mine ? $t('порог для вступления') : min && !fit ? $t('тебе нужно ещё {0}', fmt(min - my)) : $t('ты проходишь'), g.mine ? '' : min && !fit ? 'no' : 'ok'),
    ];
    const friends = g.members.filter((p) => p.friend);
    const canAsk = !g.mine && !g.requested && !g.block && g.entry === 'request' && !(S.gCardInv?.g === g.id); // по письму заявка не нужна
    const what = { open: $t('Открытая — вступишь сразу'), request: $t('По заявке — ответят глава и заместители'), closed: $t('Закрытая — сейчас никого не принимает') }[g.entry] || '';
    // открыта из письма-приглашения (22.11.2026, почта — app.js mailInvGuild): вступают по письму — сразу, без заявки и порога
    // (иначе здесь стояли бы «Подать заявку» или «Гильдия закрыта» — не то, что обещает письмо); «‹ К письму» — назад
    const inv = S.gCardInv?.g === g.id ? S.gCardInv : null;
    const bar = inv ? (inv.why
        ? `<p class="ux-gc-what no">${esc(inv.why)}</p><div class="gi-cbar one"><button class="btn" data-a="mailInvBack" data-id="${inv.mail}">‹ ${$t('К письму')}</button></div>`
        : `<p class="ux-gc-what">${$t('Тебя позвал {0} — вступишь сразу', esc(inv.by || ''))}</p><div class="gi-cbar"><button class="btn" data-a="mailInvBack" data-id="${inv.mail}">‹ ${$t('К письму')}</button><button class="btn primary ux-g-go" data-a="mailInvJoin" data-id="${inv.mail}">${$t('Вступить')}</button></div>`)
      : g.mine ? `<p class="ux-gc-what">${$t('Это твоя гильдия.')}</p>`
      : g.requested ? `<p class="ux-gc-what">${$t('Заявка отправлена — ждём ответа главы')}</p><button class="btn block" data-a="gCancel" data-id="${g.id}">${$t('Отозвать заявку')}</button>`
        : g.block ? `<p class="ux-gc-what no">${esc(g.block)}</p><button class="btn primary block ux-g-go" disabled>${g.entry === 'request' ? $t('Подать заявку') : $t('Вступить')}</button>`
          : `<p class="ux-gc-what">${what}</p><button class="btn primary block ux-g-go ux-gm-join" data-a="gJoin" data-id="${g.id}">${g.entry === 'request' ? $t('Подать заявку') : $t('Вступить')}</button>`;
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="ux-gc-head${g.art ? ' own' : ''}">${g.art ? `<img class="ux-gm-art${g.art.gif ? ' gif' : ''}" src="${esc(g.art.url)}" alt="" decoding="async">` : ''}
        <div class="ux-gc-id">${emG(g, 'xl')}<div class="grow"><h2 class="ux-gc-name">${esc(g.name)}</h2><div class="ux-gc-meta">${metaLine(g)}</div></div></div></div>
      ${g.about ? `<blockquote class="ux-gc-about"><q>${esc(g.about)}</q>${lead ? `<small>${$t('— глава {0}', esc(lead.nick))}</small>` : ''}</blockquote>` : ''}
      <div class="ux-gc-tiles">${tiles.join('')}</div>
      ${friends.length && !g.mine ? `<div class="ux-gc-frs">${ICG('friends')}<span>${$t('Здесь твои друзья: {0}', friends.map((p) => `<b>${esc(p.nick)}</b>`).join(', '))}</span></div>` : ''}
      ${canAsk ? `<label class="ux-gc-lab" for="g-note">${$t('Пара слов главе — необязательно')}</label><textarea class="field ux-gm-note" id="g-note" rows="2" maxlength="${cfg.reqNoteMax || 80}" placeholder="${$t('Например: играю каждый день, люблю битвы')}"></textarea>` : ''}
      <h3 class="ux-gc-h">${$t('Участники')} <small>${g.count} / ${g.max}${onN ? ` · ${$t('{0} в сети', onN)}` : ''}</small></h3>
      <div class="ux-gc-list">${ms.map(cardRow).join('')}</div>
      <div class="ux-gm-save ux-gc-bar">${bar}</div>`;
  }
  // inv — карточка открыта из письма-приглашения: { mail — номер письма, by — кто позвал, why — почему сейчас нельзя }
  async function openCard(id, inv = null) {
    const { card: g } = await api('guild/view', { id: Number(id) });
    S.gCardInv = inv ? { ...inv, g: g.id } : null;
    S.gCard = g;
    openSheet(gCardHtml(g));
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-gc-sh');
    stillGif('#overlay'); // гифка шапки при «меньше движения» — первый кадр, как в «Составе»
  }

  // Карточка участника (разбор 19.11.2026, п. 5): крестик; ава с точкой «в сети», роль, сколько в гильдии и когда заходил;
  // числа; «Профиль» и «Обмен» рядом; у главы — роль переключателем «Участник / Заместитель», заглушка в чате — парой
  // кнопок; «Передать главенство» и «Исключить» — отдельно внизу, красным (раньше семь одинаковых кнопок столбцом)
  // «Вызвать на бой» (лично ему, guild-board.js gdDuelTo) и «Позвать в игру» (глава и заместители; бот пишет ему в личку;
  // в игре — не нужно, звали недавно — когда; 19.11.2026, «Состав», вторая пачка)
  function callRow(p, me, officer) {
    if (me) return '';
    const on = isOn(p), gap = (G().callHours || 24) * 3600e3, called = p.called && now() - p.called < gap;
    const duel = board.inChat() ? `<button class="btn" data-a="gdDuelTo" data-id="${p.id}">${ICG('duel')}<span>${$t('Вызвать на бой')}</span></button>` : '';
    const call = !officer ? '' : on ? `<button class="btn" disabled>${ICG('bell')}<span>${$t('Уже в игре')}</span></button>`
      : called ? `<button class="btn" disabled>${ICG('bell')}<span>${$t('Позвали {0}', ago(p.called))}</span></button>`
        : `<button class="btn" data-a="gCall" data-id="${p.id}">${ICG('bell')}<span>${$t('Позвать в игру')}</span></button>`;
    return duel || call ? `<div class="ux-gm-two">${duel}${call}</div>` : '';
  }
  function memberSheet(id) {
    const g = S.guild?.guild;
    const p = g?.members.find((x) => x.id === id);
    if (!p) return;
    const me = p.id === S.me.id, lead = g.role === 'leader', dep = g.role === 'deputy';
    const days = Math.max(0, Math.floor((now() - p.joinedAt) / 86400e3));
    const canMod = !me && (lead || (dep && p.role === 'member'));
    const role = !me && lead ? `<div class="ux-gm-sec"><h4>${$t('Роль')}</h4><div class="ux-gm-seg">
        <button class="${p.role === 'member' ? 'on' : ''}" ${p.role === 'member' ? 'disabled' : `data-a="gRole" data-id="${p.id}" data-r="member"`}>${$t('Участник')}</button>
        <button class="${p.role === 'deputy' ? 'on' : ''}" ${p.role === 'deputy' ? 'disabled' : `data-a="gRole" data-id="${p.id}" data-r="deputy"`}>${$t('Заместитель')}</button></div></div>` : '';
    const mute = canMod && G().chat?.muteHours ? `<div class="ux-gm-sec"><h4>${$t('Чат')}</h4>${p.muted > now()
      ? `<div class="ux-gm-muted">${ICG('mute')}<span>${$t('Заглушён до {0}', timeOf(p.muted))}</span><button class="btn" data-a="gMute" data-id="${p.id}" data-h="0">${$t('Снять')}</button></div>`
      : `<div class="ux-gm-seg">${G().chat.muteHours.map((h) => `<button data-a="gMute" data-id="${p.id}" data-h="${h}">${h === 24 ? $t('Заглушить на сутки') : $t('Заглушить на {0} ч', h)}</button>`).join('')}</div>`}</div>` : '';
    const danger = !me && lead ? `<button class="btn" data-a="gTransferAsk" data-id="${p.id}">${ICG('crown-tiara')}<span>${$t('Передать главенство')}</span></button>` : '';
    const kick = canMod ? `<button class="btn" data-a="gKickAsk" data-id="${p.id}">${EXIT}<span>${$t('Исключить')}</span></button>` : '';
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="ux-g-chead ux-gm-chead"><div class="ava ux-g-bigava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p)}<i class="ux-gm-dot${isOn(p) ? ' on' : ''}" aria-hidden="true"></i></div>
        <div class="grow"><h2>${esc(p.nick)}</h2><div class="ux-gm-crole">${roleChip(p.role) || `<i class="ux-g-role">${$t('Участник')}</i>`}<small>${days ? `${$t('в гильдии {0} {1}', days, plural(days, 'день', 'дня', 'дней'))}` : $t('в гильдии с сегодня')}</small></div>
          <small class="ux-gm-csee${isOn(p) ? ' on' : ''}">${seenText(p.lastSeen)}</small></div></div>
      <div class="ux-g-stats"><div><b>${fmt(p.wxp || 0)}</b><small>${$t('вклад за неделю')}</small></div><div><b>${fmt(p.xp || 0)}</b><small>${$t('опыта всего')}</small></div><div><b>${fmt(p.trophies)}</b><small>${$t('трофеев')}</small></div></div>
      <div class="ux-gm-two"><button class="btn primary" data-a="playerOpen" data-id="${p.id}">${$t('Профиль')}</button>${!me && board.on() ? `<button class="btn" data-a="gdTrade" data-id="${p.id}">${ICG('swap')}<span>${$t('Обмен')}</span></button>` : ''}</div>
      ${callRow(p, me, lead || dep)}
      ${role}${mute}${danger || kick ? `<div class="ux-gm-danger">${danger}${kick}</div>` : ''}`);
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-gm-sh');
  }

  // Вторая фраза в окнах «Выйти» и «Исключить»: гильдия, которая начала битву без игрока, закрыта для него на
  // rejoinSameDays дней (сервер — guild.js backUntil). Старый сервер такого срока не шлёт, а без битв правило не
  // работает — тогда фразы нет.
  const sameNote = (text) => (G().rejoinSameDays && war.on() ? ` ${text}` : '');
  const ask = (title, text, act, id, yes, no) => openSheet(`<h2>${title}</h2><p class="muted">${text}</p>
    <div class="btns ux-g-ask"><button class="btn primary" data-a="${act}" ${id ? `data-id="${id}"` : ''}>${yes}</button><button class="btn" data-a="closeSheet">${no}</button></div>`);

  // ---------- приглашение письмом (22.11.2026) ----------
  // Хозяин игры: «над сделать чтоб можно было приглашать главам и замам гильдий по почте игроков разных потому что же щас
  // только через общий чат можно связться а многие его не чекают». Сервер — server/game/guild-invite.js, числа — roster.guild
  // .invite (нет его — старый сервер: окно «Пригласить» как было). У главы и заместителей в окне сверху — «Позвать по почте»:
  // сколько приглашений осталось сегодня, поиск по нику, @нику и id (при наборе через 0,3 с меняются только строки — поле не
  // теряет курсор), друзья без гильдии и свободные игроки (без гильдии, заходили за freeDays дня); у строки «Позвать» — или
  // почему нельзя строкой; позвали — на месте «Позван · ждёт ответа» (окно не перерисовывается). Мест нет или приглашения на
  // сегодня кончились — одна заметная строка над списком, а не одна и та же причина у каждой строки. Ниже — «Или ссылкой»
  // (прежние ссылка и «Поделиться в Telegram»). Правила — окном по «?» (gInvHow). Участнику окно — как было.
  // Состояние — S.gInv: { gid, q, busy, friends, free, list, left, perDay, done: { [id]: { at, until } }, err }.
  // Письмо-приглашение у позванного рисует почта (app.js mailInviteCard) — отсюда она берёт значок и карточку гильдии
  // (invEmblem, invCard), вступление — joinedByInvite, «Посмотреть гильдию» — openCard с invite (кнопки письма в полосе карточки).
  const INV = () => G()?.invite || null;
  const officerNow = () => !!INV() && !!S.guild?.guild && S.guild.guild.role !== 'member';
  const CHECK_IC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.4 4.3L19 7.2" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // мест нет или приглашения на сегодня кончились — позвать нельзя никого: одна строка над списком
  function invCap() {
    const I = S.gInv, g = S.guild?.guild;
    if (g && g.count >= g.max) return { ic: 'lock', b: $t('Мест нет — гильдия полная'), s: $t('позвать можно, когда освободится место') };
    if (I && I.left !== null && I.left <= 0) return { ic: 'clock', b: $t('Приглашения на сегодня кончились'), s: $t('{0} в день · новые — после полуночи по Москве', I.perDay) };
    return null;
  }
  const invCapHtml = () => { const c = invCap(); return c ? `<div class="ux-gl-stop gi-cap">${ICG(c.ic)}<span><b>${c.b}</b><small>${c.s}</small></span></div>` : ''; };
  const invLeftHtml = () => {
    const I = S.gInv;
    // «осталось 16 из 20»: что это на день — в «?» и в строке «на сегодня всё»
    return I?.left === null || I?.left === undefined ? '' : `<span class="gi-left${I.left <= 0 ? ' none' : ''}" role="status">${$t('осталось {0} из {1}', `<b>${I.left}</b>`, I.perDay)}</span>`;
  };
  // строка игрока: ава с точкой «в сети», ник, «ур. · трофеи · когда заходил», справа «Позвать» или «Позван · ждёт ответа»;
  // нельзя — строка тише, вместо подписи — причина. Рамок профиля на аве нет, как в «Кому подарить?» (у живых рамок — свои
  // анимации, а список длинный)
  function invRow(p) {
    const I = S.gInv, cap = invCap(), done = I.done[p.id], sent = done || p.sent, on = isOn(p);
    const meta = `${$t('ур. {0}', p.level)} · ${fmt(p.trophies)} ${trophySm} · <span class="${on ? 'on' : ''}">${on ? $t('в сети') : ago(p.lastSeen)}</span>`;
    const chip = `<span class="gi-sent${done && I.pop === p.id ? ' pop' : ''}" role="status"><i>${CHECK_IC}</i><span><b>${$t('Позван')}</b><small>${$t('ждёт ответа')}</small></span></span>`;
    let right = '', sub = meta, cls = '';
    if (done || (sent && (p.why || cap))) { right = chip; cls = ' sent'; }
    else if (cap) cls = ' off';
    else if (p.why) { cls = ' off'; sub = `<span class="why">${esc(p.why)}</span>`; }
    else {
      // позвали давно (больше sameDays дней), а ответа нет — можно позвать снова: старое письмо заменится новым
      if (sent) sub = `<span class="ok">${$t('позван {0} · ждёт ответа', ago(sent.at))}</span>`;
      right = `<button class="btn primary gi-go" data-a="gInvSend" data-id="${p.id}">${sent ? $t('Ещё раз') : $t('Позвать')}</button>`;
    }
    return `<div class="gi-row${cls}" data-p="${p.id}"><span class="ava gi-ava">${playerAva(p)}${on ? '<i class="gi-dot" aria-hidden="true"></i>' : ''}</span>
      <span class="grow"><b class="${p.nickColor ? 'nick-color' : ''}">${esc(p.nick)}</b><small>${sub}</small></span>${right}</div>`;
  }
  const invSec = (title, list, extra = '') => (list?.length ? `<div class="gi-sec"><h4>${title}<i>${list.length}</i></h4>${list.map(invRow).join('')}${extra}</div>` : '');
  // свободных до freeMax (20): сначала FREE_SHOW, остальные — «Показать всех» (иначе «Или ссылкой» уезжает на полтора экрана вниз)
  const FREE_SHOW = 6;
  function freeSec(I) {
    const all = I.free || [], cut = !I.allFree && all.length > FREE_SHOW + 2;
    if (!all.length) return '';
    const shown = cut ? all.slice(0, FREE_SHOW) : all;
    return `<div class="gi-sec"><h4>${$t('Свободные игроки')}<i>${all.length}</i></h4>${shown.map(invRow).join('')}
      ${cut ? `<button class="ux-gm-more gi-more" data-a="gInvMore">${$t('Показать всех · {0}', all.length)}</button>` : ''}</div>`;
  }
  const invNone = (b, s, btn = '') => `<div class="gi-none"><b>${b}</b><small>${s}</small>${btn}</div>`;
  function invWhoHtml() {
    const I = S.gInv;
    if (!I) return '';
    if (I.err) return invNone($t('Список не загрузился'), $t('Проверь связь и попробуй ещё раз'), `<button class="btn gi-retry" data-a="gInvRetry">${$t('Попробовать снова')}</button>`);
    if (I.q) {
      if (!I.list) return `<div class="gi-load">${$t('Ищем…')}</div>`;
      return I.list.length ? invSec($t('Нашлись'), I.list) : invNone($t('Никого не нашли'), $t('Проверь ник или попроси у игрока id — он есть в профиле'));
    }
    if (!I.friends) return `<div class="gi-load">${$t('Загружаем игроков…')}</div>`;
    return invSec($t('Друзья'), I.friends) + freeSec(I)
      || invNone($t('Свободных игроков пока нет'), $t('Найди игрока по нику, @нику в Telegram или id'));
  }
  // перерисовать только список, строку «нельзя никого» и счётчик — окно, поле поиска и прокрутка остаются
  function invPaint() {
    const box = $('#g-inv-who'), cap = $('#g-inv-cap'), left = $('#g-inv-left');
    if (box) box.innerHTML = invWhoHtml();
    if (cap) cap.innerHTML = invCapHtml();
    if (left) left.innerHTML = invLeftHtml();
  }
  async function invLoad() {
    const I = S.gInv;
    if (!I) return;
    let r = null;
    try { r = await api('guild/invite/who', {}, { silent: true }); } catch {}
    if (S.gInv !== I) return;
    if (!r) { if (!I.friends) I.err = true; } else Object.assign(I, { friends: r.friends || [], free: r.free || [], left: r.left, perDay: r.perDay || I.perDay, err: false, at: now() });
    invPaint();
  }
  let giTimer = 0;
  async function invFind(q) {
    const I = S.gInv;
    if (!I) return;
    clearTimeout(giTimer);
    q = String(q || '').trim().slice(0, 40);
    if (q === I.q && (I.list || !q)) return;
    I.q = q;
    I.list = null;
    invPaint();
    if (!q) return;
    let r = null;
    try { r = await api('guild/invite/who', { q }, { silent: true }); } catch {}
    if (S.gInv !== I || I.q !== q) return; // пока ждали ответ, набрали другое — придёт следующий
    I.list = r?.list || [];
    if (r) I.left = r.left;
    invPaint();
  }
  const SEARCH_GI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M15.3 15.3 20 20" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
  function inviteHtml(g, officer) {
    const free = Math.max(0, g.max - g.count);
    const how = { open: $t('по ссылке вступают сразу'), request: $t('по ссылке — заявка, решают глава и заместители'), closed: $t('гильдия закрыта: по ссылке не вступить') }[g.entry] || '';
    const link = `<div class="ux-gm-link"><input class="field" readonly value="${esc(g.link)}" aria-label="${$t('Ссылка-приглашение')}"><button class="btn" data-a="gInvCopy">${$t('Скопировать')}</button></div>
        <button class="btn primary block ux-gm-share" data-a="gInvShare" ${free && g.entry !== 'closed' ? '' : 'disabled'}><span>${$t('Поделиться в Telegram')}</span></button>`;
    const head = `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Пригласить')}</h2><span class="qt-hsub">${ICG('friend-add')}<span><b>${$t('Свободно мест: {0} из {1}', free, g.max)}</b><small>${officer ? $t('по приглашению вступают сразу') : how}</small></span></span></div>`;
    if (!officer) {
      return `${head}
        <div class="ux-gm-inv">${emG(g, 'xl')}<span class="grow"><b>${esc(g.name)}</b><small>${$t('ур. {0}', g.level)} · ${g.count} / ${g.max}${g.minTrophies ? ` · ${$t('от {0}', fmt(g.minTrophies))} ${trophySm}` : ''}</small></span></div>
        ${link}${free ? '' : `<p class="ux-gm-lp">${$t('Мест нет — гильдия полная.')}</p>`}`;
    }
    const I = S.gInv;
    return `${head}
      <section class="gi-box" aria-label="${$t('Позвать по почте')}">
        <div class="gi-h"><h3>${$t('Позвать по почте')}</h3><span id="g-inv-left">${invLeftHtml()}</span><button class="gi-q" data-a="gInvHow" aria-label="${$t('Как это работает')}"><i>?</i></button></div>
        <div class="gi-find"><input class="field" id="g-inv-q" type="search" maxlength="40" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="${$t('Ник, @ник или id')}" aria-label="${$t('Ник, @ник или id')}" value="${esc(I?.q || '')}"><button class="btn gi-go2" data-a="gInvFind" aria-label="${$t('Найти')}">${SEARCH_GI}</button></div>
        <div id="g-inv-cap">${invCapHtml()}</div>
        <div class="gi-who" id="g-inv-who">${invWhoHtml()}</div>
      </section>
      <div class="ux-w-rb gi-link"><h4>${$t('Или ссылкой')}</h4><p class="gi-how">${how}</p>${link}</div>`;
  }
  // правила приглашения — окном по «?» (в рисовке листа Испытаний), «‹ К приглашению» возвращает окно со списком как было
  function invHowHtml() {
    const c = INV() || {};
    const row = (ic, b, t) => `<div class="ux-w-rr"><i class="ux-w-ric">${ICG(ic)}</i><span><b>${b}</b>${t}</span></div>`;
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Приглашение письмом')}</h2><span class="qt-hsub">${ICG('mail')}<span><b>${$t('Письмо придёт в почту игрока')}</b><small>${$t('в нём — «Вступить» и «Отказаться»')}</small></span></span></div>
      <div class="ux-w-rb"><h4>${$t('Как это работает')}</h4>
        ${row('door-open', $t('Вступает сразу'), $t('Даже в закрытую гильдию — без заявки и порога трофеев'))}
        ${row('clock', $t('Письмо ждёт {0} дн.', c.days || 7), $t('Потом сгорает — можно позвать снова'))}
        ${row('calendar', $t('Одного игрока — раз в {0} дн.', c.sameDays || 3), $t('Ответил «нет» — снова через {0} дн. после ответа', c.sameDays || 3))}
        ${row('friend-add', $t('{0} {1} в день', c.perDay || 20, plural(c.perDay || 20, 'приглашение', 'приглашения', 'приглашений')), $t('На всю гильдию: у главы и заместителей общие'))}
        ${row('mail', $t('У игрока — до {0} приглашений', c.holdMax || 5), $t('От разных гильдий, пока он не ответит'))}
        ${row('bell', $t('Бот напомнит'), $t('Игрока нет в игре — бот напишет в Telegram, не чаще раза в сутки'))}
      </div>
      <button class="btn block gi-back" data-a="gInvite">‹ ${$t('К приглашению')}</button>`;
  }

  // Письмо-приглашение (почта, app.js mailInviteCard): значок гильдии и карточка — значок, имя, «ур. · места · кто вступает ·
  // порог», описание цитатой. Имя и описание — только из invite.guild.raw: перевод ответа их не трогает. У распущенной гильдии
  // (gone) есть только значок и имя.
  const invEmblem = (inv, cls = '') => em(inv?.guild?.emblem, cls);
  function invCard(inv) {
    const g = inv.guild || {}, name = g.raw?.name || '', about = g.raw?.about || '';
    const alive = g.level !== undefined;
    // у распущенной — только значок и имя: что гильдии больше нет, письмо говорит строкой ниже
    const line = alive ? [`${$t('ур. {0}', g.level)}`, `${g.count} / ${g.max}`, entryName(g.entry), g.minTrophies ? `${$t('от {0}', fmt(g.minTrophies))} ${trophySm}` : ''].filter(Boolean).join(' · ') : '';
    return `<div class="gi-card${alive ? '' : ' gone'}"><div class="gi-chead">${em(g.emblem, 'xl')}<span class="grow"><b>${esc(name)}</b>${line ? `<small>${line}</small>` : ''}</span></div>
      ${about ? `<q class="gi-about">${esc(about)}</q>` : ''}</div>`;
  }
  // вступил по приглашению из почты: страница гильдии из ответа (как после guild/join)
  const joinedByInvite = (r) => setView(r);


  // (победа на арене, Испытание, атака в битве и победа гильдии в битве); дорожка уровней со значком награды у каждого,
  // пройденные — галочкой, нынешний — «ты здесь», следующий подсвечен. Значки — по номеру уровня (GUILD.perks в config.js:
  // места в магазине — жетон, сундук, комиссия обмена, рамка, титул); поменял награды уровней — поправь PERK_ICON
  const PERK_ICON = { 1: 'star-gold', 2: 'gtoken', 3: 'gtoken', 4: 'chest', 5: 'gtoken', 6: 'swap', 7: 'chest', 8: 'gtoken', 9: 'toast-frame', 10: 'medal' };
  function levelsSheet() {
    const g = S.guild?.guild, cfg = G();
    if (!g) return;
    const perk = Object.fromEntries(cfg.perks.map((x) => [x.level, x]));
    const P = cfg.points || {}, top = g.xpNext === null;
    const src = [['trophy', `+${P.arenaWin || 0}`, $t('победа на арене')], S.me.abyss?.on ? ['star-gold', `+${P.trialWin || 0}`, $t('победа в Бездне')] : ['boss-move', `+${P.trialWin || 0}`, $t('победа в Испытании')],
      war.on() && P.warAttack && ['swords', `+${P.warAttack}`, $t('атака в битве гильдий')], war.on() && P.warWin && ['crown-tiara', `+${P.warWin}`, $t('гильдии за победу в битве')]].filter(Boolean);
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Уровни гильдии')}</h2><span class="qt-hsub">${ICG('level')}<span><b>${$t('Сейчас {0}-й уровень', g.level)}</b><small>${top ? $t('максимальный') : $t('до {0}-го — ещё {1} опыта', g.level + 1, fmt(g.xpNext - g.xp))}</small></span></span></div>
      <div class="ux-w-rb"><h4>${$t('Откуда опыт')}</h4>${src.map(([ic, n, t]) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${ICG(ic)}</i><span><b>${n}</b>${t}</span></div>`).join('')}</div>
      <div class="ux-w-rb"><h4>${$t('Награды уровней')}</h4><div class="ux-gm-road">${cfg.levels.map((need, i) => {
        const n = i + 1, got = g.level >= n, cur = g.level === n, nx = g.level + 1 === n;
        return `<div class="ux-gm-step${got ? ' got' : ''}${cur ? ' cur' : ''}${nx ? ' next' : ''}"><span class="ux-gm-sn"><b>${n}</b></span><i class="ux-gm-sic" aria-hidden="true">${ICG(PERK_ICON[n] || 'star-gold')}</i>
          <span class="grow"><b>${n === 1 ? $t('Гильдия создана') : esc(perk[n]?.text || '')}</b>${cur ? `<small class="here">${$t('ты здесь')}</small>` : n > 1 ? `<small>${$t('{0} опыта', fmt(need))}</small>` : ''}</span>${got ? `<i class="ux-g-ok" aria-label="${$t('открыто')}">✓</i>` : ''}</div>`;
      }).join('')}</div></div>`);
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh');
  }

  // ---------- действия ----------
  const refresh = () => { if (S.tab === 'guild') render(); };
  const handlers = {
    gCreate: () => {
      S.gForm = { mode: 'create', name: '', about: '', emblem: 'star:violet', entry: 'open', min: 0 };
      S.gForm0 = formKey(S.gForm);
      openForm();
    },
    gSettings: () => {
      const g = S.guild?.guild;
      if (!g) return;
      S.gForm = { mode: 'edit', name: g.name, about: g.about || '', emblem: g.emblem, entry: g.entry, min: g.minTrophies || 0 };
      S.gForm0 = formKey(S.gForm);
      openForm();
    },
    // готовая фраза для описания: дописывается в конец (через точку), если влезает в предел
    gAboutTip: (d) => {
      readForm();
      const F = S.gForm, max = G().aboutMax || 120, t = d.t || '';
      if (!F || !t || F.about.includes(t)) return;
      const base = F.about.trim(), next = base ? `${base}${/[.!?…]$/.test(base) ? ' ' : '. '}${t}` : t;
      if (next.length > max) { toast($t('Описание — не длиннее {0} символов', max)); return; }
      F.about = next;
      const a = $('#g-about');
      if (a) a.value = next;
      formSync();
    },
    gShape: (d) => { readForm(); S.gForm.emblem = `${d.s}:${S.gForm.emblem.split(':')[1]}`; formSync(); },
    gColor: (d) => { readForm(); S.gForm.emblem = `${S.gForm.emblem.split(':')[0]}:${d.c}`; formSync(); },
    gEntry: (d) => { readForm(); S.gForm.entry = d.e; formSync(); },
    gSubmit: async () => {
      readForm();
      const F = S.gForm;
      const body = { about: F.about, entry: F.entry, minTrophies: F.min };
      if (F.mode === 'create') {
        setView(await api('guild/create', { ...body, name: F.name, emblem: F.emblem }));
        S.gForm = null;
        closeSheet();
        refresh();
        foundedSheet();
        return;
      } else {
        const g = S.guild?.guild;
        if (g?.role === 'leader') { body.emblem = F.emblem; if (F.name.trim() !== g.name) body.name = F.name; }
        setView(await api('guild/edit', body));
        toast($t('Настройки сохранены'));
      }
      S.gForm = null;
      closeSheet();
      refresh();
    },
    gSearch: () => searchNow(), // Enter в поле поиска — сразу
    gSearchClear: () => { S.gq = ''; S.gFound = null; S.gFind = false; refresh(); },
    // лупа в заголовке «Куда вступить»: открыть поле (с курсором) или закрыть его вместе с найденным
    gFind: () => {
      if (S.gFind || S.gFound) { S.gFind = false; S.gq = ''; S.gFound = null; refresh(); return; }
      S.gFind = true; refresh(); setTimeout(() => $('#gq')?.focus(), 0);
    },
    // «Вступить» / «Заявка» в строке списка и в «Подходит тебе»: первое нажатие — «Вступить?», второе — вступление (без
    // сообщения главе: его можно написать в карточке гильдии)
    gJoinRow: (d, el) => {
      if (!el.classList.contains('ask')) {
        document.querySelectorAll('.ux-gl-join.ask').forEach((b) => { if (b !== el) unask(b); });
        el.dataset.lbl = el.innerHTML; el.classList.add('ask'); el.innerHTML = d.e === 'request' ? $t('Отправить?') : $t('Вступить?');
        el._t = setTimeout(() => unask(el), 3500);
        return null;
      }
      unask(el);
      S.gFind = false;
      return handlers.gJoin({ id: d.id });
    },
    gOpen: (d) => openCard(d.id),
    gJoin: async (d) => {
      const note = ($('#g-note')?.value || '').trim(); // заявка с сообщением главе (19.11.2026)
      const r = await api('guild/join', { id: Number(d.id), ...(note ? { note } : {}) });
      setView(r);
      S.gFound = null;
      closeSheet();
      toast(r.joined ? `${$t('Ты в гильдии «{0}»', S.guild?.guild?.name || '')}` : $t('Заявка отправлена'));
      refresh();
    },
    gCancel: async (d) => { setView(await api('guild/cancel', { id: Number(d.id) })); closeSheet(); toast($t('Заявка отозвана')); refresh(); },
    gAccept: async (d) => { const r = await api('guild/accept', { user: Number(d.id) }); setView(r); if (r.accepted) toast($t('В гильдии новый участник')); refresh(); },
    gDecline: async (d) => { setView(await api('guild/decline', { user: Number(d.id) })); refresh(); },
    gMember: (d) => memberSheet(Number(d.id)),
    gRole: async (d) => { setView(await api('guild/role', { user: Number(d.id), role: d.r })); closeSheet(); toast(d.r === 'deputy' ? $t('Назначен заместителем') : $t('Снят с заместителей')); refresh(); },
    gTransferAsk: (d) => {
      const p = S.guild?.guild?.members.find((x) => x.id === Number(d.id));
      if (p) ask($t('Передать главенство?'), `${$t('{0} станет главой гильдии. Ты останешься в гильдии.', esc(p.nick))}`, 'gTransfer', p.id, $t('Передать'), $t('Отмена'));
    },
    gTransfer: async (d) => { setView(await api('guild/transfer', { user: Number(d.id) })); closeSheet(); toast($t('Главенство передано')); refresh(); },
    gKickAsk: (d) => {
      const p = S.guild?.guild?.members.find((x) => x.id === Number(d.id));
      if (p) ask(`${$t('Исключить {0}?', esc(p.nick))}`, `${$t('Вступить снова игрок сможет не раньше чем через {0} ч.', G().rejoinHours)}${sameNote($t('Если гильдия начнёт битву без него, вернуться он сможет только через {0} дн.', G().rejoinSameDays))}`, 'gKick', p.id, $t('Исключить'), $t('Отмена'));
    },
    gKick: async (d) => { setView(await api('guild/kick', { user: Number(d.id) })); closeSheet(); toast($t('Игрок исключён')); refresh(); },
    // Глава просто так не выходит (раньше об этом был абзац под составом): окно говорит, что сделать сначала
    gLeaveAsk: () => {
      // глава (разбор «Состава», п. 13): сразу список участников с «Передать» — после передачи выйти можно как всем;
      // один в гильдии — её можно только распустить
      if (S.guild?.guild?.role === 'leader') {
        const g = S.guild.guild, others = g.members.filter((p) => p.id !== S.me.id).sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role] || (b.wxp || 0) - (a.wxp || 0));
        openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
          <h2>${$t('Ты глава гильдии')}</h2>
          <p class="muted ux-gm-lp">${others.length ? $t('Чтобы выйти, сначала передай главенство — выбери, кому:') : $t('Ты в гильдии один — её можно только распустить.')}</p>
          ${others.length ? `<div class="ux-gm-pick">${others.map((p) => `<div class="ux-gm-pr"><span class="ava">${playerAva(p)}<i class="ux-gm-dot${isOn(p) ? ' on' : ''}" aria-hidden="true"></i></span><span class="grow"><span class="ux-gm-nick"><b>${esc(p.nick)}</b>${roleChip(p.role)}</span><small>${seenText(p.lastSeen)}</small></span><button class="btn" data-a="gTransferAsk" data-id="${p.id}">${$t('Передать')}</button></div>`).join('')}</div>`
            : `<button class="btn block ux-gm-dbtn" data-a="gDisbandAsk">${EXIT}<span>${$t('Распустить гильдию')}</span></button>`}`);
        return $('#overlay .sheet')?.classList.add('qt-sh', 'ux-gm-sh');
      }
      return ask($t('Выйти из гильдии?'), `${$t('Вступить в другую или создать свою можно будет через {0} ч.', G().rejoinHours)}${sameNote($t('Если гильдия начнёт битву без тебя, вернуться в неё можно будет только через {0} дн.', G().rejoinSameDays))}`, 'gLeave', 0, $t('Выйти'), $t('Остаться'));
    },
    // обучение гильдий заново: без гильдии — что это и как вступить, в гильдии — обход разделов
    gHow: () => ctx.guildTour?.(),
    gLeave: async () => { setView(await api('guild/leave')); closeSheet(); toast($t('Ты вышел из гильдии')); refresh(); },
    gDisbandAsk: () => ask($t('Распустить гильдию?'), $t('Гильдия, её уровень и опыт исчезнут насовсем. Все участники останутся без гильдии.'), 'gDisband', 0, $t('Распустить'), $t('Отмена')),
    gDisband: async () => { setView(await api('guild/disband')); S.gForm = null; closeSheet(); toast($t('Гильдия распущена')); refresh(); },
    gLevels: () => levelsSheet(),
    // ---- вкладки страницы и чат ----
    gdTab: (d) => {
      if (!['chat', 'war', 'shop', 'board', 'members', 'log'].includes(d.t) || tabNow() === d.t) return;
      S.gdTab = d.t;
      // битва и магазин сверяются с сервером при входе на вкладку — тихо: загруженное остаётся на экране (war.again;
      // 11.12.2026 reset выбрасывал данные, и каждое переключение «Битва» ↔ «Магазин» шло через заготовку)
      if (d.t === 'war' || d.t === 'shop') war.again(d.t);
      render(true);
    },
    gSay: async () => {
      const C = chat(), inp = $('#g-say');
      if (!C || !inp) return;
      const text = inp.value.replace(/\s+/g, ' ').trim();
      if (!text) { inp.value = ''; S.gDraft = ''; fitSay(); syncSay(); return; }
      if (C.queue.length >= QUEUE_MAX) return; // слишком много ждёт отправки — текст остаётся в поле
      inp.value = '';
      S.gDraft = '';
      fitSay();
      syncSay();
      enqueue(C, text); // сообщение — в ленте сразу, полупрозрачным; ответ сервера делает его обычным
    },
    gOlder: async () => {
      const C = chat();
      if (!C || !C.msgs.length || C.older) return;
      C.older = true;
      try { applyChat(await api('guild/chat', { before: C.msgs[0].id })); } catch {} finally { C.older = false; }
    },
    gDown: () => {
      const el = $('#g-msgs'), C = S.gChat;
      if (!el || !C) return;
      glide(el, C);
      C.below = 0;
      showDown(C);
    },
    // Нажатие по сообщению — меню у пузыря (openMenu): «Ответить / Копировать / Профиль», у своего — «Удалить», главе и
    // заместителям — ещё «Закрепить» и «Удалить» у любого. Второе нажатие по тому же сообщению меню закрывает. До
    // 28.11.2026 нажатие открывало окно «Удалить сообщение?» (и только у своего или у главы с заместителями).
    gMsg: (d, el) => {
      const row = el?.closest?.('.ux-g-msg') || $(`#g-msgs .ux-g-msg[data-m="${Number(d.id)}"]`);
      if (!row) return;
      if (String(window.getSelection?.() || '').trim()) return; // выделяют текст мышью
      if (menuFor && rowOf(menuFor) === row) closeMenu(); else openMenu(row);
    },
    // Окно приглашения (разбор «Состава», п. 9): сколько мест, кто может вступить по ссылке, ссылка с «Скопировать»,
    // «Поделиться в Telegram» (раньше кнопка сразу открывала «поделиться», а вне Telegram молча копировала). С 22.11.2026
    // у главы и заместителей сверху — «Позвать по почте» (inviteHtml; список приходит следом — invLoad), ссылка ниже.
    // Список, загруженный меньше минуты назад, показывается сразу и тихо сверяется; поиск при открытии — пустой.
    gInvite: () => {
      const g = S.guild?.guild;
      if (!g?.link) return;
      const officer = officerNow();
      if (officer) {
        const old = S.gInv?.gid === g.id && now() - (S.gInv.at || 0) < 60e3 ? S.gInv : null;
        S.gInv = { gid: g.id, q: '', list: null, friends: old?.friends || null, free: old?.free || null, left: old ? old.left : null, perDay: INV().perDay, done: old?.done || {}, err: false, at: old?.at || 0 };
      }
      openSheet(inviteHtml(g, officer));
      $('#overlay .sheet')?.classList.add('qt-sh', 'ux-gm-sh', ...(officer ? ['gi-sh'] : []));
      if (officer) invLoad();
    },
    // «Позвать» (22.11.2026): письмо игроку; строка меняется на месте — «Позван · ждёт ответа», счётчик на сегодня — меньше;
    // кончились приглашения — строка «на сегодня всё» и строки без кнопок (invPaint). Отказ сервера — его текст уведомлением
    // (api), список сверяется заново
    gInvSend: async (d, el) => {
      const I = S.gInv, id = Number(d.id);
      if (!I || !(id >= 1)) return;
      if (el) el.disabled = true;
      let r;
      try { r = await api('guild/invite', { to: id }); } catch { if (el?.isConnected) el.disabled = false; invLoad(); return; }
      if (S.gInv !== I) return;
      I.done[id] = { at: r.sent.at, until: r.sent.until };
      I.left = r.left;
      for (const p of [...(I.friends || []), ...(I.free || []), ...(I.list || [])]) if (p.id === id) { p.sent = I.done[id]; delete p.why; }
      ctx.notifyHaptic?.('success');
      I.pop = calm() ? 0 : id; // разово: отметка «Позван» встаёт с отскоком
      if (invCap()) invPaint();
      else {
        for (const row of document.querySelectorAll(`#g-inv-who .gi-row[data-p="${id}"]`)) {
          const p = [...(I.friends || []), ...(I.free || []), ...(I.list || [])].find((x) => x.id === id);
          if (p) row.outerHTML = invRow(p);
        }
        const left = $('#g-inv-left');
        if (left) left.innerHTML = invLeftHtml();
      }
      I.pop = 0;
    },
    gInvFind: () => { const el = $('#g-inv-q'); invFind(el?.value || ''); el?.blur(); }, // «Найти» и Enter — сразу, клавиатура убирается
    gInvRetry: () => { if (S.gInv) { S.gInv.err = false; invPaint(); invLoad(); } },
    gInvMore: () => { if (S.gInv) { S.gInv.allFree = true; invPaint(); } },
    gInvHow: () => { openSheet(invHowHtml()); $('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh', 'gi-rsh'); },
    gInvShare: () => {
      const g = S.guild?.guild;
      if (!g?.link) return;
      const text = `${$t('Вступай в гильдию «{0}» в UWU', g.name)}`;
      if (IN_TG && /^https:/.test(g.link)) tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(g.link)}&text=${encodeURIComponent(text)}`);
      else { navigator.clipboard?.writeText(g.link); toast($t('Вне Telegram: ссылка скопирована')); }
    },
    gInvCopy: async () => {
      const g = S.guild?.guild;
      if (!g?.link) return;
      try { await navigator.clipboard.writeText(g.link); toast($t('Ссылка скопирована')); } catch { $('#overlay .ux-gm-link input')?.select(); toast($t('Выдели ссылку и скопируй')); }
    },
    // заявки (п. 10): все разом — по очереди, как по одной
    gAcceptAll: async () => {
      let n = 0;
      for (const id of (S.guild?.guild?.requests || []).map((p) => p.id)) {
        try { const r = await api('guild/accept', { user: id }); setView(r); if (r.accepted) n++; } catch { break; }
      }
      if (n) toast($t('Принято в гильдию: {0}', n));
      refresh();
    },
    gLogAll: () => { S.gLogAll = !S.gLogAll; refresh(); },
    gCall: async (d) => {
      const r = await api('guild/call', { user: Number(d.id) });
      setView(r);
      toast(`${$t('Позвали {0} — бот напишет в Telegram', esc(r.called?.nick || ''))}`);
      memberSheet(Number(d.id));
      refresh();
    },
    gWeekHide: () => { const g = S.guild?.guild; if (g?.summary) { try { localStorage.setItem(weekHidKey(g), g.summary.week); } catch {} } refresh(); },
    gArtOff: async () => {
      readForm();
      setView(await api('guild/art', { remove: true }));
      toast($t('Снова зал гильдии'));
      openForm();
      refresh();
    },
  };

  // ---- закреплённый вызов (разбор чата 19.11.2026, п. 2) ----
  // Вызов на бой живёт полторы минуты, а в ленте стоит обычной карточкой: отлистал выше — пропустил. Пока он открыт, а его
  // карточки в ленте не видно, над строкой ввода — одна строка: кто зовёт, режим, сколько осталось, «Принять» (свой —
  // «Снять», сбор 2 на 2 — «К вызову»); нажатие по строке — лента едет к карточке. Видна ли карточка — IntersectionObserver
  // по ленте, без своего цикла кадров. Секунды пишет board.tick (как в карточке).
  let pinIO = null, pinFor = 0;
  function pinOff() { pinIO?.disconnect(); pinIO = null; pinFor = 0; }
  function pinSync() {
    const box = $('#g-pin'), el = $('#g-msgs'), C = S.gChat;
    if (!box || !el || !C) return;
    const open = [...C.msgs].reverse().find((m) => m.duel?.s === 'open' && m.duel.expiresAt > now());
    if (!open) { box.hidden = true; if (box.innerHTML) box.innerHTML = ''; box._h = ''; pinOff(); return; }
    const html = board.pinHtml(open.duel, open);
    if (box._h !== html) { box.innerHTML = html; box._h = html; board.tick(); }
    const card = el.querySelector(`.ux-g-dc[data-c="${open.id}"]`);
    if (pinFor === open.id && pinIO?._el === card) return;
    pinOff();
    pinFor = open.id;
    if (!card) { box.hidden = false; return; }
    pinIO = new IntersectionObserver(([e]) => { box.hidden = e.isIntersecting; }, { root: el, threshold: 0.6 });
    pinIO._el = card;
    pinIO.observe(card);
  }
  handlers.gPinGo = () => {
    const card = $('#g-msgs')?.querySelector(`.ux-g-dc[data-c="${pinFor}"]`);
    card?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  };

  // ---- стикеры ----
  // кнопка в поле ввода: открыть лоток (клавиатура при этом закрывается) или закрыть
  handlers.gStkTray = () => {
    const C = chat();
    if (!C) return;
    if (!C.stk) $('#g-say')?.blur();
    setTray(!C.stk);
  };
  // стикер из лотка — в чат: сразу в ленте полупрозрачным (как своё сообщение), голос — сразу, лоток закрывается
  handlers.gStkSend = (d) => {
    const C = chat();
    if (!C || !emoIds().includes(d.e) || C.queue.length >= QUEUE_MAX) return;
    setTray(false);
    enqueue(C, '', d.e);
    stPlay($(`#g-msgs .ux-g-msg[data-p="${pendKey}"] .ux-g-st img`), d.e);
  };
  // стикер в ленте: его голос и то же меню, что у текста (ответить, профиль, удалить; «Копировать» у стикера нет)
  handlers.gStk = (d, el) => {
    if (emoKnown().includes(d.e)) stPlay(el?.querySelector?.('img'), d.e); // чужой стикер из набора акции — тоже
    handlers.gMsg(d, el);
  };
  // ---- меню сообщения, ответ, цитата (28.11.2026 — как в общем чате; сами функции — выше, у applyChat) ----
  handlers.gMenuX = () => { closeMenu(); };
  handlers.gMenuReply = () => startReply(menuFor);
  handlers.gMenuCopy = () => { const m = menuFor; closeMenu(); if (m) copyText(m.raw); };
  // карточка игрока — окном поверх страницы; закрыли — снова чат
  handlers.gMenuProfile = () => { const m = menuFor; closeMenu(); if (m) return openPlayer?.(m.uid); };
  // главе и заместителям: закрепить текст над лентой объявлением или снять его
  handlers.gMenuPin = async () => {
    const m = menuFor, C = S.gChat;
    closeMenu();
    if (!m || !C) return;
    if (C.pin?.id === m.id) { await api('guild/unpin'); C.pin = null; annSync(); toast($t('Объявление снято')); }
    else { const r = await api('guild/pin', { id: m.id }); C.pin = r.pin; annSync(); toast($t('Сообщение закреплено над лентой')); }
  };
  // «Удалить»: первое нажатие — вопрос на той же строке, второе — удалить
  handlers.gMenuDel = (d, el) => {
    const m = menuFor;
    if (!m) return;
    if (!el.classList.contains('on')) {
      el.classList.add('on');
      el.innerHTML = `${IC_TRASH}<span><b>${$t('Точно удалить?')}</b><small>${$t('Нажми ещё раз')}</small></span>`;
      haptic?.('light');
      const row = rowOf(m);
      if (row) placeMenu(row);
      return;
    }
    return removeMsg(m);
  };
  handlers.gQuote = (d) => jumpTo(Number(d.id));
  handlers.gReplyGo = () => { const r = S.gChat?.reply; if (r) return jumpTo(r.id); };
  handlers.gReplyX = () => { if (S.gChat?.reply) { S.gChat.reply = null; rbarSync(); } };

  // строка битвы над лентой — на вкладку «Битва»
  handlers.gWarGo = () => handlers.gdTab({ t: 'war' });
  // ---- вторая пачка разбора чата (19.11.2026) ----
  // быстрая фраза — сразу в чат (как набранный текст)
  handlers.gQuick = (d) => {
    const C = chat(), t = PHRASES()[Number(d.i)];
    if (!C || !t || C.queue.length >= QUEUE_MAX) return;
    enqueue(C, t);
  };
  // ник из подсказки: «@наб» у курсора → «@Ник »
  handlers.gAt = (d) => {
    const inp = $('#g-say'), p = S.guild?.guild?.members.find((x) => x.id === Number(d.id));
    if (!inp || !p) return;
    const end = inp.selectionEnd ?? inp.value.length, k = inp.value.lastIndexOf('@', end - 1);
    if (k < 0) return;
    inp.value = `${inp.value.slice(0, k)}@${p.nick} ${inp.value.slice(end)}`;
    const pos = k + p.nick.length + 2;
    inp.setSelectionRange(pos, pos);
    inp.focus();
    S.gDraft = inp.value;
    fitSay();
    syncSay();
  };
  // кто сейчас в игре — окно со списком; отсюда же — вызов на бой
  handlers.gOnline = () => {
    const on = onlineMembers();
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Сейчас в игре')}</h2>
      ${on.length ? `<div class="ux-g-list">${on.map((p) => memberRow(p, 'playerOpen')).join('')}</div>` : `<p class="muted">${$t('Из гильдии сейчас в игре никого.')}</p>`}
      ${on.length && board.inChat() ? `<button class="btn primary block ux-g-onl-go" data-a="gdDuelOpen">${$t('Бросить вызов')}</button>` : ''}`);
  };
  // объявление: целиком; главе и заместителям — «Открепить»; сообщение ещё в ленте — «К сообщению»
  handlers.gAnn = () => {
    const p = S.gChat?.pin;
    if (!p) return;
    const off = S.guild?.guild?.role !== 'member', there = S.gChat.msgs.some((m) => m.id === p.id);
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Объявление')}</h2>
      <div class="ux-g-quote"><b>${esc(p.nick)}</b><span>${esc(p.raw)}</span></div>
      <p class="small muted">${$t('Закрепление — {0} · {1}', esc(p.by || ''), `${dayName(p.pinAt || p.at)} ${esc(timeOf(p.pinAt || p.at))}`)}</p>
      ${there || off ? `<div class="btns ux-g-ask">${there ? `<button class="btn primary" data-a="gAnnGo">${$t('К сообщению')}</button>` : ''}${off ? `<button class="btn" data-a="gUnpin">${$t('Открепить')}</button>` : ''}</div>` : ''}`);
  };
  handlers.gAnnGo = () => {
    closeSheet();
    const node = $(`#g-msgs .ux-g-msg[data-m="${S.gChat?.pin?.id}"]`);
    if (!node) return;
    node.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    node.classList.remove('ux-g-flash'); void node.offsetWidth; node.classList.add('ux-g-flash');
  };
  handlers.gUnpin = async () => {
    await api('guild/unpin');
    if (S.gChat) S.gChat.pin = null;
    closeSheet();
    annSync();
    toast($t('Объявление снято'));
  };
  // заглушить участника на час или сутки, 0 — снять
  handlers.gMute = async (d) => {
    const h = Number(d.h);
    setView(await api('guild/mute', { user: Number(d.id), hours: h }));
    closeSheet();
    toast(h ? $t('Заглушка поставлена') : $t('Заглушка снята'));
    refresh();
  };
  // ---- просьбы об осколках (п. 11) ----
  // Окно выбора: свои тянки (открытые или с осколками, ещё не на всех звёздах) — Common и Rare, а в воскресенье ещё
  // Epic: просьба одна, Epic — вместо них (хозяин игры, 19.11.2026: «либо 1 рейр либо 3 комона раз в 12ч», «по
  // воскресеньям можно один раз запросить 1 эпик», «Вместо»); нажатие — выбрать, «Попросить» — просьба в чат. Просить
  // можно редко, поэтому — в два нажатия.
  const RQ_ORDER = ['epic', 'rare', 'common'];
  function reqSheet() {
    const R = G().req;
    if (!R) return;
    const daily = reqDaily(), epic = reqEpic();
    const mine = S.roster.cards.filter((c) => R.need[c.rarity] && (c.rarity === 'epic' ? epic : daily) && !c.special && (S.me.cards[c.id]?.unlocked || S.me.cards[c.id]?.shards > 0) && !(S.me.cards[c.id]?.stars >= 10))
      .sort((a, b) => RQ_ORDER.indexOf(a.rarity) - RQ_ORDER.indexOf(b.rarity) || (S.me.cards[a.id]?.stars || 0) - (S.me.cards[b.id]?.stars || 0) || a.name.localeCompare(b.name));
    const sel = mine.find((c) => c.id === S.gReqSel) || null;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Попросить осколки')}</h2>
      <div class="ux-g-chips"><i class="${daily ? 'on' : ''}">${$t('{0} · {1} или {2} · {3} — раз в {4} ч', esc(S.roster.rarity.common.label), R.need.common, esc(S.roster.rarity.rare.label), R.need.rare, R.everyHours)}</i><i class="${epic ? 'on' : ''}">${$t('в воскресенье вместо них — {0} · {1}', esc(S.roster.rarity.epic.label), R.need.epic)}</i></div>
      ${daily ? '' : `<p class="small muted ux-g-rq-wait">${$t('Новая просьба — через {0} ч', Math.max(1, Math.ceil(((S.me.guild?.reqNext || 0) - now()) / 3600e3)))}</p>`}
      ${mine.length ? `<div class="ux-g-rqg">${mine.map((c) => `<button class="ux-g-rqt${c.id === S.gReqSel ? ' on' : ''}" data-a="gReqSel" data-id="${c.id}">${cardHtml(c.id, { mini: true, noVerse: true })}<small>${esc(c.name)}</small></button>`).join('')}</div>`
        : `<p class="muted">${$t('Просить можно осколки своих тянок Common и Rare, а по воскресеньям — Epic.')}</p>`}
      <button class="btn primary block ux-g-rq-ask" data-a="gReqPost" ${sel ? '' : 'disabled'}>${sel ? $t('Попросить {0} · {1}', esc(sel.name), `+${R.need[sel.rarity]}`) : $t('Выбери тянку')}</button>`);
  }
  handlers.gReqNew = () => { S.gReqSel = null; reqSheet(); };
  handlers.gReqSel = (d) => { S.gReqSel = S.gReqSel === d.id ? null : d.id; reqSheet(); };
  handlers.gReqPost = async () => {
    if (!S.gReqSel) return;
    const r = await api('guild/req/post', { card: S.gReqSel });
    if (S.me?.guild) { S.me.guild.reqNext = r.next; S.me.guild.reqEpic = !!r.epic; }
    S.gReqSel = null;
    closeSheet();
    toast($t('Просьба — в чате гильдии'));
    poll();
  };
  // подарить осколок: карточка — на месте, окошко «Осколок подарен» (giftToast в app.js: тянка → кому, искры летят из
  // кнопки в кошелёк); старый app.js без него — обычное уведомление
  handlers.gReqGive = async (d, el) => {
    const rect = el?.getBoundingClientRect?.();
    const r = await api('guild/req/give', { id: Number(d.id) });
    const m = S.gChat?.msgs.find((x) => x.id === r.msg);
    if (m) { m.req = r.req; patchCard($('#g-msgs'), m); }
    haptic?.('soft');
    if (giftToast && m) giftToast(m.req.card, m.nick, r.iskry, rect);
    else toast($t('Осколок подарен · +{0} искр', r.iskry));
  };
  // смотреть чужой бой (п. 12): экран боя без ходов (app.js watchBattle)
  handlers.gdWatch = (d) => { if (typeof d.bid === 'string' && d.bid) watchBattle?.(d.bid); };

  // обмен с участником напрямую — окно обмена второй фазы (public/phase2.js) с ним вместо друга
  handlers.gdTrade = (d) => {
    const p = S.guild?.guild?.members.find((x) => x.id === Number(d.id));
    if (p) return tradeOpen({ id: p.id, nick: p.nick, avatar: p.avatar, photo: p.photo, avatarAlt: p.avatarAlt, frame: p.frame });
  };
  Object.assign(handlers, board.handlers);
  Object.assign(handlers, war.handlers);

  // Приглашение по ссылке (startapp=g_<id> или /start g_<id> у бота): карточка гильдии на вкладке «Гильдия».
  // В обучении не мешаем: запоминаем и покажем, когда игрок сам откроет вкладку.
  function invite(id) {
    id = Number(id);
    if (!(id >= 1) || !G() || S.me?.features?.guild === false) return; // гильдии игроку пока закрыты (закрытый тест)
    if (!S.me?.tutorial?.done || S.me?.guild) { if (!S.me?.guild) pendingInvite(id); return; }
    S.tab = 'guild';
    S.guild = null;
    render();
    openCard(id).catch(() => {});
  }

  // reset — игрок нажал на вкладку «Гильдия»: поиск сбрасывается, страница сверяется с сервером (guildPage)
  // duelNews — чужой вызов в гильдии из фонового опроса; modeLabel — подпись режима дружеского боя (экран боя в app.js)
  // duelWait — фоновый опрос сказал, что игрок стоит в вызове гильдии: снова ждём бой (после перезапуска игры)
  // Обучение гильдий (tutorial.js) ведёт игрока по разделам страницы: tourTab — открыть раздел, если он есть;
  // tourHas — есть ли раздел или возможность у этого сервера и этого игрока (duel — вызов на дружеский бой из чата);
  // tourNow — какой раздел открыт сейчас (к нему обучение вернёт страницу)
  const tourTab = (t) => {
    if (S.tab !== 'guild' || !S.guild?.guild) return false;
    if (tabNow() !== t) handlers.gdTab({ t });
    return tabNow() === t;
  };
  const tourHas = (t) => !!({ chat: hasChat(), duel: board.inChat(), war: war.on(), shop: war.on(), board: board.on(), members: true }[t]);
  // письмо-приглашение в почте (22.11.2026, app.js mailInviteCard): значок и карточка гильдии, вступление по письму,
  // карточка гильдии с «Вступить» по письму (inv: { mail, by, why })
  return { guildPage, handlers, dot, invite, afterRender, unread, duelNews: board.news, duelWait: board.waitOn, modeLabel: board.modeLabel, tourTab, tourHas, tourNow: () => tabNow(),
    invEmblem, invCard, joinedByInvite, cardFor: (id, inv) => openCard(id, inv),
    reset: () => { S.gStale = true; S.gFound = null; S.gq = ''; board.reset(); war.reset(); },
    // гильдия приехала листанием вкладок (app.js pvAfter, 11.12.2026): как reset, но данные открытой вкладки гильдии
    // («Битва», «Магазин», «Обмен») не выбрасываются — перечитываются тихо, без заготовки на время ответа сервера
    again: () => { S.gStale = true; S.gFound = null; S.gq = ''; const t = tabNow(); board.again(t); war.again(t); },
    prefetch: () => (S.guild ? Promise.resolve() : load(true)) };
}
