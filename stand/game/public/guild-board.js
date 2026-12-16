import { $t, plural as i18nPlural } from '/i18n.js';

// Гильдии, часть «б» (15.11.2026, docs/gildii.md §5, §6, §8).
//   • Дружеские бои — в чате гильдии (хозяин игры, 15.11.2026: «перенести дружеские бои в чат гильдии»): «+» у поля
//     ввода открывает окно «Дружеский бой» с тремя режимами — «1 на 1», «Выбор карт», «2 на 2». В «Выборе карт» и
//     2 на 2 карты у сторон равные (16.11.2026), в «1 на 1» — свои основные команды, все карты на максимальном уровне
//     (17.11.2026, вместо «Зеркала»). «Зеркала», «Классики» и «Правила» больше нет, но их карточки остались в лентах — подписи
//     режимов сохранены. Вызов встаёт в ленту карточкой (chatCard — её разметка, саму ленту ведёт
//     public/guild.js), её видит вся гильдия, кто первым принял — тот и соперник. Сбор 2 на 2 — четыре места в
//     карточке: к тому, кто позвал, или против. Карточка живёт в ленте и после: «выбирают карты», «бой идёт», кто
//     победил, «вызов истёк» или «снят». Сервер — server/game/guild-duel.js.
//   • «Выбор карт» — как Mega Draft в Clash Royale (блок «Выбор карт» ниже): вызов приняли — у обоих во весь экран
//     открывается общее поле тянок; берут по очереди, взятая летит с поля в команду. Закрыл окно — опрос откроет его
//     снова: из выбора не уходят. Все тянки взяты — бой открывается сам.
//   • Вкладка «Обмен» страницы гильдии — доска обмена: объявления «хочу эту — отдам одну из этих на выбор» (до
//     GUILD.trade.adsMax с игрока, на выбор — до GUILD.trade.optsMax своих, 28.11.2026; одна на выбор — прежнее «отдаю —
//     хочу»), откликнувшийся сам выбирает, что получит, — обмен сразу; тут же обычные предложения обмена (с участником
//     меняются и напрямую — кнопка в его карточке). Сервер — server/game/guild-trade.js и trade.js.
// Доска обмена — S.gdBoard = { gid, ads, adsAt }: пока она на экране, сверяется раз в 15 с (в покое — раз в 45 с);
// меняется только то, что изменилось, страница не перерисовывается. Секунды до конца вызова пишет tickLeft в готовую
// разметку ([data-until]) — в самой разметке времени нет, иначе она менялась бы каждую секунду. Жду боя (свой вызов или
// место в сборе) — отдельный опрос guild/duel/wait раз в 1,2 с, на любой странице: бой начался — открывается сам. Чужой
// вызов, пока игрок не в чате, приходит фоновым опросом duel/inbox (app.js) — окном «Вызов в гильдии», один раз на вызов.
// Вечных анимаций нет. Имена обработчиков и полей состояния — с приставкой gd (таблица обработчиков и S — общие на игру).
export function createBoard(ctx, own) {
  const { S, api, render, openSheet, closeSheet, esc, toast, now, tg, playerAva, skel, idle, cardHtml, openBattle, busy, sfx, notifyHaptic, haptic, fmt, ICON, avatarHtml, celebrate, walletBump } = ctx;
  // числа гильдий; «вкладка обмена на экране»; «чат на экране»; сверить чат сейчас; открыт ли свой вызов
  const { G, onBoard, chatOn, chatPoll, myOpenDuel } = own;
  // раскладка текста гильдии (guild.js): плитки с числами, список правил и «?» у заголовка
  const { qBtn, rulesSheet } = own.text;
  const seen = (t) => own.seenText?.(t) || ''; // «в сети» / «был … назад» (guild.js)
  const $ = (sel) => document.querySelector(sel);
  const plural = i18nPlural;
  const RAR = ['common', 'rare', 'epic', 'legendary', 'mythic'];
  const SWAP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5"/></svg>';
  // значок «Дружеский бой» (тот же, что на кнопке в строке ввода чата: icons/duel.webp, 19.11.2026) — в шапке карточки
  // вызова и в закреплённой строке
  const DUEL_IC = '<img src="/visuals/icons/duel.webp?v=2" alt="" width="160" height="160" draggable="false">';
  const SWORDS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5L18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/></svg>';
  const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffd36b" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round" d="M3.5 18.5l-1.4-10 5.6 4L12 5l4.3 7.5 5.6-4-1.4 10z"/></svg>';

  // обмен и бои есть, если сервер их умеет (числа в roster.guild) и игроку они открыты (закрытый тест — ключ guildb)
  const on = () => !!G()?.duel && !!G()?.trade && S.me?.features?.guildb !== false;
  // вызов на бой — из чата: сервер вешает его карточкой в ленту (roster.guild.chat.duels)
  const inChat = () => on() && !!G()?.chat?.duels;

  // ---------- названия ----------
  // classic и rule — режимы до 16.11.2026, mirror — до 17.11.2026: вызвать их нельзя, но их карточки ещё стоят в лентах
  const modeName = (m) => ({ own: $t('1 на 1'), mirror: $t('Зеркало'), draft: $t('Выбор карт'), duo: $t('2 на 2'), classic: $t('Классика'), rule: $t('Правило') }[m] || '');
  const modeHint = (m) => ({ own: $t('свои команды'), draft: $t('берёте по очереди'), duo: $t('двое против двоих') }[m] || '');
  const modeText = (m) => ({
    own: $t('Каждый — своей командой с арены. Все карты — на максимальном уровне.'),
    draft: $t('Общее поле тянок: берёте по очереди. Каждому — две Mythic, две Legendary и одна Epic.'),
    duo: $t('Двое на двое. У каждого три тянки, ход у напарников общий.'),
  }[m] || '');
  const ruleName = (r) => ({ cute: $t('Только Милые'), bold: $t('Только Дерзкие'), elegant: $t('Только Элегантные'), nomythic: $t('Без Mythic'),
    energy: $t('+1 Вдохновение'), crit: $t('Ослепительно чаще') }[r] || '');
  // подпись режима боя: «Правило: Только Милые» (и для экрана боя — app.js)
  const modeLabel = (mode, rule) => (mode === 'rule' && rule ? `${modeName('rule')}: ${ruleName(rule)}` : modeName(mode));
  const cname = (id) => esc(S.CARDS[id]?.name || '');
  const mini = (id) => `<div class="mini ux-g-shard">${cardHtml(id, { preview: true, noVerse: true })}</div>`;

  // ---------- секунды до конца вызова ----------
  const secLeft = (t) => Math.max(0, Math.ceil((t - now()) / 1000));
  function tickLeft() {
    document.querySelectorAll('.ux-g-left[data-until]').forEach((el) => {
      const s = secLeft(Number(el.dataset.until));
      const say = el.dataset.say;
      const text = say === 'answer' ? `${$t('ответить — {0} с', s)}` : say === 'sec' ? `${$t('{0} с', s)}` : `${$t('осталось {0} с', s)}`;
      if (el.textContent !== text) el.textContent = text;
    });
  }

  // ---------- закреплённый вызов над строкой ввода чата (разбор чата 19.11.2026, п. 2; guild.js pinSync) ----------
  function pinHtml(c, m) {
    const host = c.a[0] || { id: m.uid, nick: m.nick };
    // личный вызов (19.11.2026): не тому, кому брошен, — метка «лично», как в карточке ленты, а не погашенное «Принять»
    const other = c.to && c.to !== S.me?.id && !c.mine;
    const btn = c.mode === 'duo' ? `<button class="btn" data-a="gPinGo">${$t('К вызову')}</button>`
      : c.mine ? `<button class="btn" data-a="gdDuelLeave">${$t('Снять')}</button>`
        : other ? `<i class="ux-g-dc-for">${$t('лично')}</i>`
          : `<button class="btn primary" data-a="gdDuelJoin" data-id="${c.did}" ${c.block ? 'disabled' : ''}>${$t('Принять')}</button>`;
    const who = c.mine ? (c.to ? $t('Твой вызов — ждём {0}', esc(c.toNick)) : $t('Твой вызов'))
      : other ? $t('{0} вызывает {1}', esc(host.nick), esc(c.toNick)) : esc(host.nick);
    return `<i class="ux-g-pin-ic" aria-hidden="true">${DUEL_IC}</i><button class="ux-g-pin-t" data-a="gPinGo"><b>${who}</b>`
      + `<span>${esc(modeLabel(c.mode, c.rule))} · <small class="ux-g-left" data-until="${c.expiresAt}" data-say="sec"></small></span></button>${btn}`;
  }

  // ---------- карточка вызова в ленте чата ----------
  // c — вид карточки с сервера (chatCards в guild-duel.js): s — open (живой: кто встал, сколько ждать, block — почему
  // принять нельзя), battle (бой идёт; me — я в нём), done (win — 'a': победила сторона позвавшего), gone (why: expired
  // — истёк, cancelled — снят). m — само сообщение (автор). Кнопки — те же обработчики, что у окна вызова.
  function chatCard(c, m) {
    const head = `<div class="ux-g-dc-top"><i class="ux-g-dc-ic">${DUEL_IC}</i><b>${$t('Дружеский бой')}</b><span>${esc(modeLabel(c.mode, c.rule))}</span></div>`;
    const names = (list) => list.map((p) => esc(p.nick)).join(' & ');
    if (c.s === 'open' && c.mode !== 'duo') {
      const host = c.a[0] || { id: m.uid, nick: m.nick };
      // личный вызов (19.11.2026, «Состав», вторая пачка): видят все, принять может только тот, кому он брошен
      const forMe = c.to && c.to === S.me?.id, other = c.to && !forMe && !c.mine;
      const btn = c.mine ? `<button class="btn" data-a="gdDuelLeave">${$t('Снять')}</button>`
        : other ? `<i class="ux-g-dc-for">${$t('лично')}</i>`
          : `<button class="btn primary" data-a="gdDuelJoin" data-id="${c.did}" ${c.block ? 'disabled' : ''}>${$t('Принять')}</button>`;
      const who = c.mine ? (c.to ? `${$t('Твой вызов — ждём {0}', `<b>${esc(c.toNick)}</b>`)}` : $t('Твой вызов — ждём соперника'))
        : forMe ? `${$t('{0} вызывает тебя на бой', `<b>${esc(host.nick)}</b>`)}`
          : c.to ? `${$t('{0} вызывает {1}', `<b>${esc(host.nick)}</b>`, `<b>${esc(c.toNick)}</b>`)}` : `${$t('{0} зовёт на бой', `<b>${esc(host.nick)}</b>`)}`;
      return `${head}<div class="ux-g-dc-row"><span class="ava">${playerAva(host)}</span>
        <div class="grow"><div class="ux-g-dc-who">${who}</div>
          <small class="ux-g-left" data-until="${c.expiresAt}"></small></div>${btn}</div>
        ${!c.mine && !other && c.block ? `<div class="small muted ux-g-why">${esc(c.block)}</div>` : ''}`;
    }
    if (c.s === 'open') {
      // сбор 2 на 2: два места у каждой стороны; свободное место — кнопка, пока игрок сам не стоит в этом сборе
      const seat = (p) => `<span class="ux-g-seat${p.id === S.me.id ? ' me' : ''}"><i class="ava">${playerAva(p)}</i><b>${esc(p.nick)}</b></span>`;
      const free = (side) => (c.joined || c.block ? `<span class="ux-g-seat free"><i class="ava"></i><b>${$t('свободно')}</b></span>`
        : `<button class="ux-g-seat free" data-a="gdDuelJoin" data-id="${c.did}" data-side="${side}"><i class="ava">+</i><b>${$t('встать')}</b></button>`);
      const team = (list, side) => `<div class="ux-g-team">${[0, 1].map((k) => (list[k] ? seat(list[k]) : free(side))).join('')}</div>`;
      return `${head}<div class="ux-g-vs">${team(c.a, 'a')}<i>${$t('против')}</i>${team(c.b, 'b')}</div>
        <div class="ux-g-dc-foot"><small class="ux-g-left" data-until="${c.expiresAt}"></small>${c.joined
          ? `<button class="btn" data-a="gdDuelLeave">${c.mine ? $t('Снять вызов') : $t('Уйти из сбора')}</button>` : ''}</div>
        ${!c.joined && c.block ? `<div class="small muted ux-g-why">${esc(c.block)}</div>` : ''}`;
    }
    if (c.s === 'draft') {
      // вызов приняли, оба выбирают карты (участнику окно выбора откроет опрос — кнопка здесь не нужна)
      return `${head}<div class="ux-g-dc-res"><span>${names(c.a)}</span><i>${$t('против')}</i><span>${names(c.b)}</span></div>
        <div class="ux-g-dc-foot"><small class="ux-g-dc-live">${$t('выбирают карты')}</small></div>`;
    }
    if (c.s === 'battle') {
      return `${head}<div class="ux-g-dc-res"><span>${names(c.a)}</span><i>${$t('против')}</i><span>${names(c.b)}</span></div>
        <div class="ux-g-dc-foot"><small class="ux-g-dc-live">${$t('бой идёт')}</small>${c.me ? `<button class="btn" data-a="battleResume">${$t('Вернуться в бой')}</button>` : c.bid ? `<button class="btn ux-g-watch" data-a="gdWatch" data-bid="${esc(c.bid)}"><img src="/visuals/icons/watch.webp?v=2" alt="" width="160" height="160"><span>${$t('Смотреть')}</span></button>` : ''}</div>`;
    }
    if (c.s === 'done') {
      const wb = c.win === 'b', w = wb ? c.b : c.a, l = wb ? c.a : c.b;
      // карточка до 19.11.2026 — без статы: кто кого победил
      if (!Array.isArray(c.k)) return `${head}<div class="ux-g-dc-res done"><span class="win"><i class="ux-g-crown">${CROWN}</i>${names(w)}</span><i>${$t('победа над')}</i><span>${names(l)}</span></div>`;
      // Итог со статой (19.11.2026, хозяин игры: «оставалось только после проведенного боя с небольшой статой»): счёт —
      // сколько тянок выбила каждая сторона, победитель слева; ниже фишками — «Звезда боя» победителей (как MVP в итоге
      // боя), сколько шёл бой и чем кончился, если не тем, что все тянки ушли с подиума (жюри, сдача, три пропуска хода)
      const [kw, kl] = wb ? [c.k[1], c.k[0]] : c.k;
      const why = { jury: $t('решение жюри'), surrender: c.mode === 'duo' ? $t('выход из боя') : $t('сдача'), afk: $t('три пропуска хода') }[c.r];
      const mvp = c.mvp && S.CARDS[c.mvp.id];
      const turns = c.t ? `${c.t} ${i18nPlural(c.t, 'ход', 'хода', 'ходов')}` : '';
      const chips = [
        mvp ? `<span class="mvp"><i class="ava">${playerAva({ avatar: c.mvp.id, avatarAlt: 0 })}</i><b>${esc(mvp.name)}</b><em>MVP</em></span>` : '',
        turns || why ? `<span>${[turns, why].filter(Boolean).join(' · ')}</span>` : '',
      ].join('');
      // ники стороны — столбиком: в 2 на 2 «ник & ник» в одну строку длинным ником прятал напарника
      const side = (list) => `<span class="nm">${list.map((p) => `<b>${esc(p.nick)}</b>`).join('')}</span>`;
      return `${head}<div class="ux-g-dc-sb"><span class="w"><i class="ux-g-crown">${CROWN}</i>${side(w)}</span>`
        + `<b class="ux-g-dc-score" aria-label="${$t('выбито {0} : {1}', kw, kl)}"><em>${kw}</em><i>:</i><em>${kl}</em></b><span class="l">${side(l)}</span></div>`
        + (chips ? `<div class="ux-g-dc-stats">${chips}</div>` : '');
    }
    return `${head}<div class="small muted ux-g-dc-gone">${c.why === 'cancelled' ? $t('Вызов снят') : $t('Вызов истёк — никто не принял')}</div>`;
  }

  // ---------- доска обмена: данные ----------
  const fresh = () => (S.gdBoard && S.gdBoard.gid === S.guild?.guild?.id ? S.gdBoard : null);
  async function load() {
    const g = S.guild?.guild;
    if (!g || S.gdBoardBusy) return;
    S.gdBoardBusy = true;
    try {
      const ads = await api('guild/ads', {}, { silent: true });
      if (S.guild?.guild?.id !== g.id) return;
      setBoard({ gid: g.id, ads, adsAt: Date.now() });
    } catch (e) {
      // доска не отдалась: связь пропала или обмен игроку закрыли (закрытый тест) — показать причину, если показать нечего
      if (!fresh()?.ads) { S.gdBoard = { gid: g.id, error: e?.message || $t('Ошибка'), ads: null }; if (onBoard()) render(true); }
    } finally { S.gdBoardBusy = false; }
  }
  function setBoard(B) {
    const first = !fresh()?.ads;
    S.gdBoard = B;
    if (!onBoard()) return;
    if (first || !$('#gd-trade')) render(true); else patch();
  }
  // часть доски, которая меняется без перерисовки страницы
  const parts = (B) => [['#gd-trade', tradeHtml(B.ads)]];
  function patch() {
    const B = fresh();
    if (!B?.ads) return;
    for (const [sel, html] of parts(B)) { const el = $(sel); if (el && el._h !== html) { el.innerHTML = html; el._h = html; } }
  }
  // после перерисовки страницы: запомнить, что стоит в части доски (первая сверка её не пересоберёт), и вписать секунды
  function afterRender() {
    const B = onBoard() ? fresh() : null;
    if (B?.ads) for (const [sel, html] of parts(B)) { const el = $(sel); if (el) el._h = html; }
    tickLeft();
  }

  // игру свернули в Telegram (страница при этом остаётся «видимой» — событие deactivated): доска не опрашивается
  let away = false;
  tg?.onEvent?.('deactivated', () => { away = true; });
  tg?.onEvent?.('activated', () => { away = false; });
  setInterval(() => {
    tickLeft(); // секунды в карточках вызовов (чат), в окне входящего вызова и в окне выбора карт
    draftTick(); // время выбора на исходе, а тянка выбрана — берём её
    if (!onBoard() || document.hidden || away || S.battle) return;
    const B = fresh();
    if (!B?.ads) return; // первая загрузка — из boardHtml
    if (Date.now() - (B.adsAt || 0) > (idle?.() ? 45e3 : 15e3)) load();
  }, 1000);

  // ---------- жду боя ----------
  // Свой вызов висит в чате или я стою в сборе 2 на 2: раз в 1,2 с спрашиваем сервер. Бой начался — открываем его, где
  // бы игрок ни был в игре (кроме сцены, обучения и другого боя — тогда ждём). Вызов истёк — говорим.
  // Пока идёт выбор карт, опрос вдвое чаще: взятая соперником тянка должна улететь с поля сразу.
  let waitT = 0, waitN = 0;
  function startWait() {
    if (S.gdWait) return;
    S.gdWait = true;
    clearInterval(waitT);
    waitT = setInterval(() => { if (S.gdDraft || waitN++ % 2 === 0) waitTick(); }, 600);
  }
  function stopWait() { S.gdWait = false; S.gdWaitEndAt = Date.now(); clearInterval(waitT); }
  // Фоновый опрос (duel/inbox, раз в 4 с) сказал, что игрок стоит в вызове гильдии (gwait): позвал, встал в сбор или
  // выбирает карты, а ожидание не идёт — игру перезапустили. Ждём снова. Ответ опроса мог уйти до того, как ожидание
  // кончилось (вызов истёк, снят), — тогда 6 с его не слушаем: иначе «вызов истёк» прозвучало бы дважды.
  function waitOn() {
    if (S.gdWait || !inChat() || Date.now() - Math.max(S.gdWaitEndAt || 0, S.gdLeftAt || 0) < 6e3) return;
    startWait();
  }
  async function waitTick() {
    if (!S.gdWait) { clearInterval(waitT); return; }
    if (S.gdWaitBusy || document.hidden || busy()) return;
    S.gdWaitBusy = true;
    let r;
    // did — поле этого вызова у клиента уже есть: сервер пришлёт только взятые тянки и чей ход
    try { r = await api('guild/duel/wait', S.gdDraft ? { did: S.gdDraft.id } : {}, { silent: true }); } catch { return; } finally { S.gdWaitBusy = false; }
    if (!S.gdWait) return;
    if (r.state === 'battle') {
      if (busy()) return;
      draftDone(r.picks, r.battle);
    } else if (r.state === 'draft') {
      if (!busy()) draftSheet(r.draft);
    } else if (r.state === 'none') {
      stopWait();
      const wasDraft = !!S.gdDraft;
      endDraft();
      // только что сам снял вызов или ушёл из сбора — опрос ленты, ушедший до этого, мог снова включить ожидание: молча
      if (Date.now() - (S.gdLeftAt || 0) > 6e3) toast(wasDraft || r.why === 'draft' ? $t('Выбор карт отменён — соперник вышел') : $t('Вызов истёк — никто не принял'));
      if (chatOn()) chatPoll();
    }
  }
  function startBattle(b) {
    S.gdDraft = null;
    closeSheet();
    sfx('gift');
    notifyHaptic('success');
    // Бой уже идёт не первый ход (игрок вернулся в игру позже, чем бой начался): без заставки и без повтора всего, что
    // было, — пока шёл бы повтор, время хода на сервере уходило бы дальше. Дальше события придут опросом с b.seq.
    if (b.state?.turn > 1) openBattle({ ...b, events: [], before: null });
    else openBattle(b, true);
  }

  // ---------- вкладка «Обмен» ----------
  // объявление: «отдаёт give за want»; чужое — можно откликнуться, если block пуст
  // ---------- вкладка «Обмен» (разбор 19.11.2026: «1 2 3 4 6 7 8 9 10 11 12 13 сцену 14 15») ----------
  // Шапка — нарисованная доска объявлений (visuals/trade-board.webp, Nano Banana Pro в рисовке шкафа магазина, п. 12), под
  // ней лимиты обменов плитками (п. 9), причина «сам пока не можешь» — одной плашкой (п. 2; с ней и объявление не повесить —
  // п. 3, сервер отдаёт её в self), «Повесить объявление»; объявления — записками на булавке: свои, «можно обменять», «сейчас
  // нельзя» свёрнуто (п. 4). В записке всё с моей стороны: слева «отдашь», справа «получишь», стрелка в одну сторону (п. 1);
  // портреты без мелких надписей карты (п. 7); комиссия фишкой (п. 9); кнопки от 40 px (п. 8). Пустая доска — проводница (п. 14).
  const ICO = (n) => `<img src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" draggable="false" decoding="async">`;
  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  const face = (id, cls = '') => `<span class="ux-tr-pt r-${S.CARDS[id]?.rarity || 'common'}${cls ? ` ${cls}` : ''}">${avatarHtml(id)}</span>`;
  // объявление «на выбор» (28.11.2026): что предложено (старый сервер — одна give), какой из предложенных у автора уже нет,
  // сколько своих можно предложить (старый сервер — одну: окно объявления работает по-прежнему)
  const optsOf = (a) => (Array.isArray(a.opts) && a.opts.length ? a.opts : [a.give]);
  const isOut = (a, id) => (Array.isArray(a.out) ? a.out.includes(id) : !!a.gone);
  const optsMax = () => fresh()?.ads?.optsMax || G()?.trade?.optsMax || 1;
  const feeChip = (n) => `<span class="ux-tr-fee" aria-label="${$t('комиссия {0}', fmt(n))}">${ICO('iskra')}<b>${fmt(n)}</b></span>`;
  const isNew = (id) => !S.me?.cards?.[id]?.unlocked;
  const unlockNeed = (id) => S.roster?.rarity?.[S.CARDS[id]?.rarity]?.unlock || 0;
  // что даст мне осколок этой тянки (п. 10): у закрытой — сколько до открытия или «откроется!», у открытой — до звезды
  function gainOf(id) {
    const e = S.me?.cards?.[id], s = e?.shards || 0, need = unlockNeed(id);
    if (!e?.unlocked) return s + 1 >= need ? { open: true, t: $t('откроется!') } : { t: $t('{0}/{1} → {2}/{1} до открытия', s, need, s + 1) };
    if (e.starNeed) return s + 1 >= e.starNeed ? { star: true, t: $t('хватит на звезду') } : { t: $t('{0}/{1} → {2}/{1} до звезды', s, e.starNeed, s + 1) };
    return { t: $t('лишний осколок') };
  }
  // записка: give — что отдаю я, get — что получаю я; top — шапка; act — кнопки; why — почему сейчас нельзя
  function noteHtml({ give, get, top, act = '', why = '', cls = '', rarity, labels }) {
    const L = labels || [$t('отдашь'), $t('получишь')];
    return `<div class="ux-tr-note ${cls}" style="--rc:var(--r-${rarity})"><i class="ux-tr-pin" aria-hidden="true">${ICO('pin')}</i>
      <div class="ux-tr-top">${top}</div>
      <div class="ux-tr-deal"><div class="ux-tr-side">${face(give)}<small>${L[0]}</small><b>${cname(give)}</b></div>
        <i class="ux-tr-arr">${ARROW}</i>
        <div class="ux-tr-side get">${face(get)}${isNew(get) ? `<i class="ux-tr-new">${$t('новая')}</i>` : ''}<small>${L[1]}</small><b>${cname(get)}</b></div>
        ${act ? `<div class="ux-tr-act">${act}</div>` : ''}</div>
      ${why ? `<p class="ux-tr-why">${esc(why)}</p>` : ''}</div>`;
  }
  const byHtml = (p) => `<span class="ux-tr-by"><i class="ava">${playerAva(p)}</i><b>${esc(p.nick)}</b></span>`;
  const adLeft = (A, a) => Math.max(1, Math.ceil((a.at + (A.adDays || 7) * 864e5 - now()) / 864e5));
  const lc = (s) => (s ? s[0].toLowerCase() + s.slice(1) : '');
  // объявление на доске: своё — «отдаёшь → хочешь» и «Снять»; чужое — с моей стороны: «отдашь» (его want) → «получишь» (его give)
  // Своё, которое сейчас не возьмут из-за меня самого (лимиты обменов этой редкости, искры на комиссию — сервер, stuck), —
  // с причиной под запиской (25.11.2026: автор не видел, что его объявление никто не может взять)
  // Записка «на выбор» (28.11.2026): одна тянка с одной стороны, ряд предложенных — с другой; каких у автора уже нет —
  // погашены. Своя: слева «отдаёшь одну из», справа «хочешь»; чужая: слева «отдашь», справа «получишь одну на выбор». Кнопки —
  // строкой под сделкой (справа им места нет). Имён у маленьких портретов нет — они в окне отклика.
  function multiNoteHtml(a, { top, act = '', why = '', cls = '' }) {
    const mine = !!a.mine;
    const many = `<div class="ux-tr-many${mine ? '' : ' get'}"><span class="ux-tr-row">${optsOf(a).map((id) => face(id, isOut(a, id) ? 'sm out' : 'sm')).join('')}</span>
      <small>${mine ? $t('отдаёшь одну из') : $t('получишь одну на выбор')}</small></div>`;
    const one = `<div class="ux-tr-side${mine ? ' get' : ''}">${face(a.want)}<small>${mine ? $t('хочешь') : $t('отдашь')}</small><b>${cname(a.want)}</b></div>`;
    return `<div class="ux-tr-note multi ${cls}" style="--rc:var(--r-${a.rarity})"><i class="ux-tr-pin" aria-hidden="true">${ICO('pin')}</i>
      <div class="ux-tr-top">${top}</div>
      <div class="ux-tr-deal multi${mine ? ' mine' : ''}">${mine ? many : one}<i class="ux-tr-arr">${ARROW}</i>${mine ? one : many}</div>
      ${act ? `<div class="ux-tr-act row">${act}</div>` : ''}
      ${why ? `<p class="ux-tr-why">${esc(why)}</p>` : ''}</div>`;
  }
  function adNote(A, a, state) {
    const multi = optsOf(a).length > 1;
    if (a.mine) {
      const top = `<span class="ux-tr-by me">${ICO('note')}<b>${$t('Твоё объявление')}</b></span><span class="ux-tr-age">${$t('ещё {0} дн.', adLeft(A, a))}</span>`;
      const act = `<button class="btn ux-tr-btn" data-a="gdAdDrop" data-id="${a.id}">${$t('Снять')}</button>`;
      const why = a.gone ? (multi ? $t('Свободных осколков из предложенных у тебя больше нет — обмен не пройдёт.') : $t('Свободного осколка у тебя больше нет — обмен не пройдёт.'))
        : a.stuck ? $t('Пока его никто не сможет взять: {0}', lc(a.stuck))
          : multi && a.out?.length ? $t('Погасших у тебя больше нет — их не выберут.') : '';
      if (multi) return multiNoteHtml(a, { top, act, why, cls: 'mine' });
      return noteHtml({ give: a.give, get: a.want, rarity: a.rarity, cls: 'mine', labels: [$t('отдаёшь'), $t('хочешь')], top, act, why });
    }
    const fee = A.fees?.[a.rarity];
    const top = `${byHtml(a.by)}${fee !== undefined ? feeChip(fee) : ''}`;
    const why = state === 'cant' ? a.block || '' : '';
    // на выбор — «Выбрать»: окно, где откликнувшийся сам берёт одну из предложенных (takeSheet)
    if (multi) return multiNoteHtml(a, { top, why, cls: state, act: state === 'can' ? `<button class="btn primary ux-tr-btn" data-a="gdAdAsk" data-id="${a.id}">${$t('Выбрать')}</button>` : '' });
    return noteHtml({ give: a.want, get: a.give, rarity: a.rarity, cls: state, top, why,
      act: state === 'can' ? `<button class="btn primary ux-tr-btn" data-a="gdAdAsk" data-id="${a.id}">${$t('Обменять')}</button>` : '' });
  }
  // прямые предложения (из карточки участника): входящее — «Принять» / «Отклонить», своё — «Отменить»; срок — 48 ч
  function offerNote(t, inc) {
    const left = Math.max(1, Math.ceil((t.expiresAt - now()) / 3600e3));
    return noteHtml({ give: inc ? t.want : t.give, get: inc ? t.give : t.want, rarity: t.rarity, cls: inc ? 'inc' : 'out',
      top: `<span class="ux-tr-by">${ICO('letter')}<b>${inc ? $t('от {0}', esc(t.fromNick)) : $t('для {0}', esc(t.toNick))}</b></span><span class="ux-tr-age">${$t('ещё {0} ч', left)}</span>${feeChip(t.fee)}`,
      act: inc ? `<button class="btn primary ux-tr-btn" data-a="gdTradeAsk" data-id="${t.id}">${$t('Принять')}</button><button class="btn ux-tr-btn ux-tr-no" data-a="gdTradeNo" data-id="${t.id}">${$t('Отклонить')}</button>`
        : `<button class="btn ux-tr-btn" data-a="gdTradeNo" data-id="${t.id}">${$t('Отменить')}</button>` });
  }
  function offersHtml(T) {
    if (!T || (!T.incoming.length && !T.outgoing.length)) return '';
    return `${T.incoming.length ? `<h4 class="ux-tr-h">${$t('Тебе предлагают')} <em>${T.incoming.length}</em></h4>${T.incoming.map((t) => offerNote(t, true)).join('')}` : ''}
      ${T.outgoing.length ? `<h4 class="ux-tr-h">${$t('Твои предложения')} <em>${T.outgoing.length}</em></h4>${T.outgoing.map((t) => offerNote(t, false)).join('')}` : ''}`;
  }
  function tradeHtml(A) {
    const L = A.limits, self = A.self, tr = S.roster?.trade || {};
    const mine = A.ads.filter((a) => a.mine), others = A.ads.filter((a) => !a.mine);
    // обмены на сегодня кончились — тоже одна плашка на доску (объявление при этом повесить можно: оно висит неделю)
    const dayOut = !self && !!L && L.day[0] >= L.day[1];
    const stopTxt = self || (dayOut ? $t('Обмены на сегодня кончились — новые после полуночи по Москве') : '');
    // осколок нужной автору тянки у меня есть (have), а мешает другое — комиссия, лимиты, сам автор: такие объявления не
    // прячем в «Сейчас нельзя», они идут своей группой, под запиской — чего не хватает (25.11.2026, жалоба на Mythic: у
    // игроков с осколками было 18 и 60 искр при комиссии 1500, а причина лежала в свёрнутом списке)
    const near = (a) => !!a.block && a.have > 0;
    const can = stopTxt ? [] : others.filter((a) => !a.block), almost = stopTxt ? [] : others.filter(near),
      cant = stopTxt ? [] : others.filter((a) => a.block && !near(a));
    // лимиты обменов (общие с обменом друзей): сколько уже было сегодня, Legendary сегодня, Mythic на неделе
    const lim = L ? `<div class="ux-tr-lim">${[['calendar', L.day, $t('обменов сегодня')], ['rarity-legendary', L.legendary, $t('Legendary в день')], ['rarity-mythic', L.mythic, $t('Mythic в неделю')]]
      .map(([ic, [n, m], t]) => `<div class="${n >= m ? 'full' : ''}"><i>${ICO(ic)}</i><b>${n}/${m}</b><small>${t}</small></div>`).join('')}</div>` : '';
    const low = self && (S.me?.level || 0) < (tr.minLevel || 10);
    const stop = stopTxt ? `<div class="ux-tr-stop">${ICO(self ? 'lock' : 'clock')}<span><b>${esc(stopTxt)}</b>${low ? `<small>${$t('сейчас у тебя {0}-й', S.me.level)}</small>` : ''}</span></div>` : '';
    const sub = self ? '' : `${mine.length}/${A.max}`; // сколько своих объявлений висит из скольких можно (то же — в заголовке «Твои объявления»)
    const post = `<button class="btn primary block ux-tr-post" data-a="gdAdNew" ${self || !A.left ? 'disabled' : ''}>${ICO('note')}<span>${$t('Повесить объявление')}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;
    // пустая доска (п. 14): проводница и «Повесить первое объявление»
    const empty = !A.ads.length ? `<div class="ux-tr-empty"><img src="/visuals/mascot-empty-still.webp?v=1" alt="" width="512" height="468" decoding="async"><b>${$t('Объявлений пока нет')}</b>
        <p>${(A.optsMax || 1) > 1 ? $t('Повесь первое: какую тянку хочешь и что отдашь за неё — до {0} на выбор. Кто-то из гильдии откликнется и выберет — обмен пройдёт сразу.', A.optsMax)
          : $t('Повесь первое: какой осколок отдаёшь и какой хочешь. Кто-то из гильдии откликнется — обмен пройдёт сразу.')}</p>
        ${self ? '' : `<button class="btn primary ux-tr-post" data-a="gdAdNew">${ICO('note')}<span>${$t('Повесить первое объявление')}</span></button>`}</div>` : '';
    const h = (t, n) => `<h4 class="ux-tr-h">${t} <em>${n}</em></h4>`;
    const open = !!S.gdTrMore;
    return `${lim}${stop}${empty || post}
      ${mine.length ? `${h($t('Твои объявления'), `${mine.length} / ${A.max}`)}${mine.map((a) => adNote(A, a)).join('')}` : ''}
      ${stopTxt ? (others.length ? `${h($t('На доске'), others.length)}${others.map((a) => adNote(A, a, 'off')).join('')}` : '')
        : can.length || almost.length ? `${can.length ? `${h($t('Можно обменять'), can.length)}${can.map((a) => adNote(A, a, 'can')).join('')}` : ''}
          ${almost.length ? `${h($t('Осколок есть — пока нельзя'), almost.length)}${almost.map((a) => adNote(A, a, 'cant')).join('')}` : ''}`
          : others.length ? `<p class="ux-tr-none">${$t('Сейчас откликнуться не на что — повесь своё объявление')}</p>` : ''}
      ${cant.length ? `<button class="ux-tr-more" data-a="gdTrMore" aria-expanded="${open}"><span>${$t('Сейчас нельзя · {0}', cant.length)}</span>${CHEV}</button>
        ${open ? `<div class="ux-tr-cant">${cant.map((a) => adNote(A, a, 'cant')).join('')}</div>` : ''}` : ''}
      ${offersHtml(A.trades)}`;
  }

  function boardHtml() {
    const B = fresh();
    if (!B) { if (!S.pv) load(); return skel('rows'); }
    if (!B.ads) return `<div class="panel"><div class="small muted">${esc(B.error || '')}</div><button class="btn block ux-g-retry" data-a="gdBoardReload">${$t('Обновить')}</button></div>`;
    return `<div class="panel ux-tr"><div class="ux-tr-hero"><div class="ux-tr-ht"><h3>${$t('Доска обмена')}</h3><small>${$t('осколки одной редкости · 1 к 1 · сразу')}</small></div>${qBtn('gdTradeHow')}</div>
      <div id="gd-trade">${tradeHtml(B.ads)}</div></div>`;
  }

  // ---------- окна ----------
  // «+» в чате — окно «Дружеский бой»: режим (плитки) и его описание; «Бросить вызов» вешает карточку в чат. Окно одно
  // и то же (тот же заголовок): выбор режима перерисовывает его на месте. Режимы — те, что прислал сервер; число плиток
  // в ряду — по их числу (data-n). Выбранный режим помнится, пока он есть у сервера.
  // кто из гильдии сейчас в игре — над «Бросить вызов» (19.11.2026, разбор чата, п. 4): есть ли кому принять
  function onlineLine() {
    const on = own.online?.() || [];
    if (!own.online) return '';
    return on.length ? `<div class="ux-g-onl"><span class="ux-g-on-av">${on.slice(0, 4).map((p) => `<i class="ava">${playerAva(p)}</i>`).join('')}</span><span>${$t('Сейчас в игре: {0}', esc(on.slice(0, 3).map((p) => p.nick).join(', ')))}${on.length > 3 ? ` ${$t('и ещё {0}', on.length - 3)}` : ''}</span></div>`
      : `<div class="ux-g-onl none">${$t('Из гильдии сейчас в игре никого — вызов могут не успеть принять')}</div>`;
  }
  // лично участнику (S.gdDuelTo — из его карточки в «Составе», 19.11.2026): режимы без 2 на 2, вместо «кто в сети» —
  // он сам и когда заходил; вызов в чате видят все, принять может только он, ему — уведомление
  const duelTarget = () => (S.gdDuelTo ? S.guild?.guild?.members.find((p) => p.id === S.gdDuelTo) || null : null);
  function duelSheet() {
    const cfg = G().duel, to = duelTarget();
    const modes = to ? cfg.modes.filter((m) => m !== 'duo') : cfg.modes;
    const N = S.gdNew && modes.includes(S.gdNew.mode) ? S.gdNew : (S.gdNew = { mode: modes[0] });
    // под заголовком — три коротких факта плашками (раньше — абзац): что за бой, без чтения. В «1 на 1» команда своя,
    // в остальных режимах карты выдаёт игра; уровень у всех карт один — максимальный
    const chips = [N.mode === 'own' ? $t('своя команда') : $t('карты равные'), $t('{0}-й уровень', cfg.level)];
    const toRow = to ? `<div class="ux-g-dto"><span class="ava">${playerAva(to)}</span><span class="grow"><b>${esc(to.nick)}</b><small>${esc(seen(to.lastSeen))}</small></span></div>` : '';
    openSheet(`<h2>${to ? $t('Вызов на бой') : $t('Дружеский бой')}</h2>
      ${toRow}
      <div class="ux-g-chips">${chips.map((x) => `<i>${x}</i>`).join('')}<i>${$t('без наград')}</i></div>
      <div class="ux-g-modes" data-n="${modes.length}">${modes.map((m) => `<button class="${m === N.mode ? 'on' : ''}" data-a="gdDuelMode" data-m="${m}"><b>${modeName(m)}</b><small>${modeHint(m)}</small></button>`).join('')}</div>
      <p class="muted ux-g-mtext">${modeText(N.mode)}</p>
      ${to ? '' : onlineLine()}
      <button class="btn primary block ux-g-go" data-a="gdDuelPost"><span>${to ? $t('Вызвать') : $t('Бросить вызов')}</span></button><div class="ux-g-go-note">${myOpenDuel() ? $t('прежний вызов снимется') : to ? $t('принять сможет только {0} — ему придёт уведомление', esc(to.nick)) : $t('вызов увидит вся гильдия')}</div>`);
  }

  // ---------- «Выбор карт» ----------
  // Как Mega Draft в Clash Royale (хозяин игры, 16.11.2026: «у вас открывается поле с картами… сетка карт, и вы по
  // очереди пикаете… добавь хорошие анимации на выбор… чтобы они к тебе в команду шли, когда ты пикаешь»). Окно во
  // весь экран: сверху соперник и его пять мест; поле — разделы по редкостям (Mythic, Legendary, Epic) с подписью,
  // сколько ещё нужно мне и сопернику; поле листается (17.11.2026, хозяин игры: «поле очень маленькое… я вообще даже
  // карты не вижу… поле надо побольше сделать»: до этого все 36 тянок стояли без прокрутки, по 9 в ряд — около 37 px
  // на тянку; теперь по 5 в ряд, 65–75 px); полоса времени;
  // строка выбора — чей ход или выбранная тянка и «Взять»; внизу своя команда: подиум (Mythic, капитан Mythic,
  // Legendary) и запас (Legendary и Epic) — места идут из набора take, который присылает сервер (с вечера
  // 16.11.2026 — две Mythic, две Legendary, одна Epic). Нажал на тянку — она выбрана и показана крупнее; «Взять» или второе нажатие —
  // взята. Время на исходе, а тянка выбрана — берётся она (draftTick), иначе игра взяла бы случайную.
  // Союз верса (три тянки одного аниме — прибавка в бою, BATTLE.union3) в выборе решает (по проверке sim:draft тот, кто
  // его собирает, побеждает берущего наугад в трёх боях из четырёх), но подсказок, что брать, нет: 17.11.2026 хозяин
  // игры: «чтобы зелёным кружочком не подсвечивались карты с одной вселенной… сама суть выбора карт в том, что ты сам
  // должен выбирать карты, а тебе игра подсказывает, какие карты стоит брать… так не должно быть». До этого тянки
  // своих версов на поле были помечены точкой, над командой стояло «ещё одна из «…» — и союз верса», под ником
  // соперника — «собирает «…»». Осталось только то, что уже есть: собранный союз — над своей командой и у соперника.
  // v — вид с сервера (guild-duel.js draftView). То, что не меняется (pool, bt, take, cols, opp), приходит один раз:
  // дальше опрос шлёт did, и в ответе только picks, turn, left, until, secs.
  // S.gdDraft = { id, v — вид (полный: свежее дописывается поверх), shown — сколько взятых уже стоит на экране,
  //   sel — выбранная тянка, sent — нажатие ушло на сервер, run — идут полёты, done — бой, который откроется после
  //   них, fresh — выбор только начался (поле «раздаётся») }.
  // Окно собирается один раз (draftBuild), дальше меняется на месте: взятая тянка летит с поля в команду (draftFly),
  // строка выбора и полоса времени обновляются (draftSync). Пересобирать окно посреди выбора нельзя — оборвались бы
  // полёты и нажатие. Движение разовое: раздача поля, полёт, посадка, смена строки выбора — transform и opacity; в
  // лёгком режиме и при «меньше движения» тянка встаёт на место без полёта. Вечных анимаций в окне нет.
  const dRarity = (id) => S.CARDS[id]?.rarity;
  const dRars = (v) => RAR.slice().reverse().filter((r) => v.take?.[r]); // от самой редкой: mythic, legendary, epic
  // Набор команды по убыванию редкости (take с сервера: сколько тянок какой редкости берёт каждый) и места — как
  // расставит бой (guild-duel.js draftTeam): первая в этом списке — капитан в центре подиума, вторая — слева,
  // третья — справа, остальные — в запасе.
  const dOrder = (v) => dRars(v).flatMap((r) => Array(v.take[r]).fill(r));
  const dSeat = (j) => (j === 0 ? 1 : j === 1 ? 0 : j);
  const dSlots = (v) => { const out = []; dOrder(v).forEach((r, j) => { out[dSeat(j)] = r; }); return out; };
  // На каком месте стоит взятая тянка: n-я своей редкости у этой стороны — n-я этой редкости в наборе. Первая
  // взятая Mythic — капитан, вторая встаёт слева от неё.
  function dSlotOf(v, p) {
    const r = dRarity(p.id), n = v.picks.filter((x) => x.by === p.by && dRarity(x.id) === r).findIndex((x) => x.id === p.id);
    return dSeat(dOrder(v).indexOf(r) + n);
  }
  const dHave = (D, r, by = 'me') => D.v.picks.filter((p) => p.by === by && dRarity(p.id) === r).length;
  const dTaken = (D, id) => D.v.picks.some((p) => p.id === id);
  // мне эту тянку ещё можно взять: она на поле и её редкость у меня не набрана
  const dCan = (D, id) => D.v.pool.includes(id) && !dTaken(D, id) && dHave(D, dRarity(id)) < (D.v.take[dRarity(id)] || 0);
  const dCard = (D, id, o = {}) => cardHtml(id, { unit: { beauty: D.v.bt?.[id] ?? S.CARDS[id]?.base?.beauty ?? 0, stars: G().duel.stars, alt: 0 }, noVerse: true, ...o });
  const dVerse = (id) => S.CARDS[id]?.verse;
  // союз верса стороны: верс, чьих тянок у неё больше всего (из уже стоящих на экране), и сколько их
  function dUnion(D, by) {
    const n = {};
    for (const p of D.v.picks.slice(0, D.shown)) if (p.by === by) n[dVerse(p.id)] = (n[dVerse(p.id)] || 0) + 1;
    const [verse, k] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [];
    const v = verse && (S.roster.verses || []).find((x) => x.id === verse);
    return k >= 2 && v ? { verse, n: k, name: v.short || v.name } : null;
  }
  const dStill = () => document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden;
  const dRoot = () => $('#overlay #gd-draft'); // в #overlay: закрытое окно ещё 0,26 с доигрывает съезд копией вне его

  function draftHtml(D) {
    const v = D.v, slots = dSlots(v), seen = v.picks.slice(0, D.shown), gone = new Set(seen.map((p) => p.id));
    // r — примерный ряд тянки на поле: по нему раздача идёт сверху вниз
    const cell = (id, r) => `<button class="mini ux-g-dp-c q-${dRarity(id)}${gone.has(id) ? ' gone' : ''}" data-a="gdDraftSel" data-id="${id}" style="--r:${r}" aria-label="${cname(id)}">${dCard(D, id, { mini: true })}</button>`;
    // разделы поля — по редкостям набора (от самой редкой), у каждого подпись: сколько ещё нужно мне и сопернику
    let row = 0;
    const secs = dRars(v).map((r) => {
      const ids = v.pool.filter((id) => dRarity(id) === r), r0 = row;
      row += Math.ceil(ids.length / 5);
      return `<div class="ux-g-dp-rar q-${r}"><div class="ux-g-dp-h"><b>${esc(S.roster.rarity?.[r]?.label || r)}</b><small data-r="${r}"></small></div>
        <div class="ux-g-dp-grid">${ids.map((id, i) => cell(id, r0 + Math.floor(i / 5))).join('')}</div></div>`;
    }).join('');
    const tray = (by) => slots.map((r, k) => {
      const p = seen.find((x) => x.by === by && dSlotOf({ ...v, picks: seen }, x) === k);
      return `<div class="mini ux-g-dp-s q-${r}${k === 1 ? ' cap' : ''}${p ? ' on' : ''}" data-k="${k}">${p ? dCard(D, p.id, { mini: true }) : ''}</div>`;
    }).join('');
    return `<h2>${$t('Выбор карт')}</h2>
      <div id="gd-draft" class="ux-g-dp${D.fresh ? ' ux-in' : ''}">
        <div class="ux-g-dp-opp"><span class="ava">${playerAva(v.opp)}</span><div class="ux-g-dp-who"><b>${esc(v.opp?.nick || '')}</b><small></small></div><div class="ux-g-dp-tray opp">${tray('opp')}</div></div>
        <div class="ux-g-dp-field">${secs}</div>
        <div class="ux-g-dp-time"><i></i></div>
        <div class="ux-g-dp-bar"></div>
        <div class="ux-g-dp-me"><small></small><div class="ux-g-dp-tray me">${tray('me')}</div></div>
      </div>`;
  }
  // строка выбора: чей ход и сколько времени — или выбранная тянка, кто она, и «Взять»
  function draftBarHtml(D) {
    const v = D.v, mine = v.turn === 'me', id = D.sel, c = id ? S.CARDS[id] : null;
    if (!v.turn) return `<div class="ux-g-dp-say"><b>${$t('Команды собраны')}</b><span>${$t('Бой начинается')}</span></div>`;
    const sec = `<small class="ux-g-left ux-g-dp-sec" data-say="sec" data-until="${v.until}"></small>`;
    if (!c) {
      const last = v.picks[v.picks.length - 1];
      const what = !mine ? $t('Можно пока присмотреть тянку') : v.left > 1 ? $t('Возьми две тянки подряд') : last?.by === 'me' ? $t('Возьми ещё одну') : $t('Возьми тянку');
      return `<div class="ux-g-dp-say${mine ? ' me' : ''}"><b>${mine ? $t('Твой ход') : `${$t('Выбирает {0}', esc(v.opp?.nick || ''))}`}</b><span>${what}</span></div>${sec}`;
    }
    const R = S.roster, full = dHave(D, c.rarity) >= (v.take[c.rarity] || 0);
    const label = esc(R.rarity[c.rarity]?.label || '');
    const why = !mine ? $t('ход соперника') : !full ? '' : v.take[c.rarity] === 1 ? `${$t('{0} у тебя уже есть', label)}` : `${$t('{0} у тебя уже набраны', label)}`;
    return `<div class="ux-g-dp-pv">${dCard(D, id)}</div>
      <div class="ux-g-dp-info"><b>${cname(id)}</b><small>${esc(R.roles[c.role]?.label || '')} · ${esc(R.styles[c.style]?.label || '')}</small><small>${esc((R.verses || []).find((x) => x.id === c.verse)?.name || '')}</small></div>
      <div class="ux-g-dp-act"><button class="btn primary ux-slash ux-hot" data-a="gdDraftTake" ${why || D.sent ? 'disabled' : ''}><span>${$t('Взять')}</span></button>${why ? `<small>${why}</small>` : sec}</div>`;
  }
  // полоса времени: один переход до нуля к концу времени на тянку (ставится заново только когда тянку взяли)
  function draftTime(D) {
    const el = dRoot()?.querySelector('.ux-g-dp-time > i'), v = D.v;
    if (!el) return;
    const key = `${v.picks.length}:${v.until}`;
    if (el._k === key) return;
    el._k = key;
    const left = v.turn ? Math.max(0, v.until - now()) : 0;
    el.style.transition = 'none';
    el.style.transform = `scaleX(${Math.min(1, left / ((v.secs || 1) * 1000)).toFixed(3)})`;
    if (left <= 0) return;
    el.getBoundingClientRect(); // стиль применён — дальше один переход
    el.style.transition = `transform ${Math.round(left)}ms linear`;
    el.style.transform = 'scaleX(0)';
  }
  // всё, что меняется без полётов: чей ход, какие редкости у меня набраны, выбранная тянка, строка выбора, время
  function draftSync(D) {
    const root = dRoot(), v = D.v;
    if (!root) return;
    if (v.turn === 'me' && root.dataset.turn === 'opp') haptic?.('medium'); // ход перешёл ко мне
    const myTurn = v.turn === 'me' && root.dataset.turn !== 'me';
    root.dataset.turn = v.turn || '';
    for (const r of dRars(v)) {
      root.classList.toggle(`ux-f-${r}`, dHave(D, r) >= v.take[r]);
      const mine = v.take[r] - dHave(D, r), theirs = v.take[r] - dHave(D, r, 'opp');
      const h = `${mine > 0 ? `<em>${$t('тебе ещё {0}', mine)}</em>` : $t('у тебя набрано')} · ${theirs > 0 ? $t('сопернику ещё {0}', theirs) : $t('у соперника набрано')}`;
      const el = root.querySelector(`.ux-g-dp-h small[data-r="${r}"]`);
      if (el && el._h !== h) { el.innerHTML = h; el._h = h; }
    }
    if (myTurn) dFocus(D);
    for (const el of root.querySelectorAll('.ux-g-dp-c.sel')) if (el.dataset.id !== D.sel) el.classList.remove('sel');
    if (D.sel) root.querySelector(`.ux-g-dp-c[data-id="${CSS.escape(D.sel)}"]`)?.classList.add('sel');
    // союз верса — только когда он уже собран (три тянки одного верса): над своей командой и под ником соперника.
    // Подсказок, какие тянки брать, нет (хозяин игры, 17.11.2026)
    const u3 = Math.round((S.roster.battle?.union3 || 0) * 100);
    const mine = u3 ? dUnion(D, 'me') : null, theirs = u3 ? dUnion(D, 'opp') : null;
    const put = (sel, h) => { const el = root.querySelector(sel); if (el && el._h !== h) { el.innerHTML = h; el._h = h; } };
    put('.ux-g-dp-me > small', mine && mine.n >= 3 ? `<b>${$t('Союз верса «{0}»: +{1}%', esc(mine.name), u3)}</b>`
      : `${$t('Твоя команда')}<i>${$t('трое на подиум, двое в запас')}</i>`);
    put('.ux-g-dp-who > small', theirs && theirs.n >= 3 ? `${$t('союз верса «{0}»', esc(theirs.name))}` : '');
    const bar = root.querySelector('.ux-g-dp-bar'), html = draftBarHtml(D);
    if (bar && bar._h !== html) { bar.innerHTML = html; bar._h = html; tickLeft(); }
    draftTime(D);
  }
  function draftBuild(D) {
    openSheet(draftHtml(D));
    $('#overlay .sheet')?.classList.add('ux-g-dps');
    draftSync(D);
  }
  // Мой ход, а на экране поля нет ни одной тянки, которую мне можно взять (свою Mythic уже набрал, а смотрю на ряд
  // Mythic), — поле доезжает до первого раздела, где они есть. Когда что-то подходящее видно, поле не трогаем.
  function dFocus(D) {
    const f = dRoot()?.querySelector('.ux-g-dp-field');
    if (!f) return;
    const fr = f.getBoundingClientRect();
    const can = [...f.querySelectorAll('.ux-g-dp-c:not(.gone)')].filter((el) => dCan(D, el.dataset.id));
    if (!can.length || can.some((el) => { const r = el.getBoundingClientRect(); return r.bottom > fr.top + 12 && r.top < fr.bottom - 12; })) return;
    const sec = can[0].closest('.ux-g-dp-rar');
    if (sec) f.scrollTo({ top: Math.max(0, sec.offsetTop - 2), behavior: dStill() ? 'auto' : 'smooth' });
  }
  // Взятая тянка летит с поля на своё место в команде: копия карты едет поверх окна (transform), на поле остаётся
  // пустое место, в конце карта встаёт в команду. fast — их несколько подряд (соперник взял две между опросами).
  async function draftFly(D, p, fast) {
    const root = dRoot();
    if (!root) return;
    const upto = { ...D.v, picks: D.v.picks.slice(0, D.shown + 1) };
    const cell = root.querySelector(`.ux-g-dp-c[data-id="${CSS.escape(p.id)}"]`), src = cell?.querySelector('.card');
    const slot = root.querySelector(`.ux-g-dp-tray.${p.by === 'me' ? 'me' : 'opp'} .ux-g-dp-s[data-k="${dSlotOf(upto, p)}"]`);
    const land = () => {
      cell?.classList.remove('sel', 'busy');
      cell?.classList.add('gone');
      if (slot) { slot.innerHTML = dCard(D, p.id, { mini: true }); slot.classList.add('on', 'ux-land'); }
    };
    if (!src || !slot || dStill()) { land(); return; }
    // тянка, которую соперник взял за краем видимой части поля, вылетает от этого края, а не из-под строки выбора
    const r0 = src.getBoundingClientRect(), fr = root.querySelector('.ux-g-dp-field')?.getBoundingClientRect(), b = slot.getBoundingClientRect();
    const top = fr ? Math.min(Math.max(r0.top, fr.top - r0.height * 0.4), fr.bottom - r0.height * 0.6) : r0.top;
    const a = { left: r0.left, top, width: r0.width, height: r0.height };
    const box = document.createElement('div');
    box.className = `mini ux-g-dp-fly q-${dRarity(p.id)}`;
    box.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;--ux-dp-cw:${a.width}px`;
    box.append(src.cloneNode(true));
    root.closest('.sheet-wrap').append(box);
    cell.classList.remove('sel', 'busy');
    cell.classList.add('gone');
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2), k = b.width / a.width;
    // по дуге: сначала карта приподнимается и растёт, потом садится на место
    const anim = box.animate([
      { transform: 'translate(0, 0) scale(1)' },
      { transform: `translate(${(dx * 0.4).toFixed(1)}px, ${(dy * 0.4 - 26).toFixed(1)}px) scale(${(Math.max(1, k) * 1.3).toFixed(3)})`, offset: 0.42 },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${k.toFixed(3)})` },
    ], { duration: fast ? 320 : 480, easing: 'cubic-bezier(.3, .15, .2, 1)' });
    await anim.finished.catch(() => {});
    box.remove(); // анимация кончилась — теперь копию можно убрать
    land();
  }
  // показать то, что взято, а на экране ещё не стоит: по одной, полётом; в конце — бой, если он уже начат
  async function draftPlay(D) {
    if (D.run) return;
    D.run = true;
    try {
      while (S.gdDraft === D && D.shown < D.v.picks.length) {
        const p = D.v.picks[D.shown];
        if (D.sel === p.id) D.sel = null;
        if (p.by === 'me') { D.sel = null; sfx('flip'); haptic?.('light'); } else sfx('tab');
        await draftFly(D, p, D.v.picks.length - D.shown > 1);
        D.shown++;
        if (S.gdDraft === D) draftSync(D);
      }
    } finally { D.run = false; }
    if (S.gdDraft !== D) return;
    draftSync(D);
    if (D.done) { const b = D.done; setTimeout(() => { if (S.gdDraft === D) startBattle(b); }, 700); }
  }
  function draftSheet(v) {
    if (!v) return;
    let D = S.gdDraft;
    if (D && D.id !== v.id) D = S.gdDraft = null; // другой вызов
    if (!D) {
      if (!v.pool) return; // короткий вид, а своего поля нет: полный придёт следующим опросом
      D = S.gdDraft = { id: v.id, v, shown: v.picks.length, sel: null, fresh: !v.picks.length };
      draftBuild(D);
      return;
    }
    // ответ, ушедший раньше последнего нажатия (взято меньше, чем уже известно), и всё, что пришло после начала боя
    if (D.done || v.picks.length < D.v.picks.length) return;
    D.v = { ...D.v, ...v };
    if (!dRoot()) { D.shown = D.v.picks.length; D.fresh = false; draftBuild(D); return; } // окно закрыли — собрать заново, без полётов
    draftPlay(D);
  }
  // Все тянки взяты, бой начат: picks — кто что взял (последние могла взять игра). Тянки долетают — и открывается бой.
  function draftDone(picks, battle) {
    stopWait();
    const D = S.gdDraft;
    if (!D || !dRoot() || !Array.isArray(picks) || picks.length < D.v.picks.length) { startBattle(battle); return; }
    D.v = { ...D.v, picks, turn: null, left: 0, until: 0 };
    D.done = battle;
    draftPlay(D);
  }
  async function draftTake(id) {
    const D = S.gdDraft;
    if (!D || D.sent || D.done || D.v.turn !== 'me' || !dCan(D, id)) return;
    D.sent = true;
    const cell = dRoot()?.querySelector(`.ux-g-dp-c[data-id="${CSS.escape(id)}"]`);
    cell?.classList.add('busy'); // карта приподнимается сразу, полёт — когда сервер ответит
    draftSync(D);
    let r;
    // n — сколько тянок было взято на экране: сервер не засчитает нажатие, если экран отстал
    try { r = await api('guild/duel/pick', { id, n: D.v.picks.length }); } catch (e) { cell?.classList.remove('busy'); throw e; } finally { D.sent = false; if (S.gdDraft === D) draftSync(D); }
    if (S.gdDraft !== D) return;
    if (r.gone) { stopWait(); endDraft(); toast($t('Выбор карт отменён — соперник вышел')); if (chatOn()) chatPoll(); return; }
    if (r.battle) { draftDone(r.picks, r.battle); return; }
    draftSheet(r.draft);
  }
  // раз в секунду: время выбора на исходе, а тянка выбрана — берём её, пока игра не взяла случайную
  function draftTick() {
    const D = S.gdDraft;
    if (!D || D.sent || D.done || D.v.turn !== 'me' || !D.sel || !dRoot()) return;
    if (D.v.until - now() < 1100 && dCan(D, D.sel)) draftTake(D.sel).catch(() => {});
  }
  // выбор кончился (бой начался или отменён): окно выбора закрывается, если оно ещё на экране
  function endDraft() {
    if (!S.gdDraft) return;
    S.gdDraft = null;
    if (dRoot()) closeSheet();
  }

  // Окно объявления (разбор 19.11.2026, п. 6): крестик; редкости — вкладки 40 px; «Отдаёшь» и «Хочешь» — портретами без
  // мелких надписей (п. 7) с именем и меткой (нет у тебя · 1/3, ★ до звезды); у «Хочешь» — поиск по имени и версу (прячет
  // плитки на месте, атрибутом hidden); выбор не перерисовывает окно (прокрутка и поиск остаются) — меняются отметки и полоса
  // снизу (закреплена, как у прокачки в карточке тянки): «отдаёшь → хочешь», комиссия, «Повесить».
  const SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  const markOf = (id) => {
    const e = S.me?.cards?.[id];
    if (!e?.unlocked) return `<i class="ux-tr-mk new">${$t('нет · {0}/{1}', Math.min(e?.shards || 0, unlockNeed(id)), unlockNeed(id))}</i>`;
    return e.starNeed ? `<i class="ux-tr-mk">★ ${Math.min(e.shards || 0, e.starNeed)}/${e.starNeed}</i>` : '';
  };
  const verseName = (id) => (S.roster?.verses || []).find((x) => x.id === S.CARDS[id]?.verse)?.name || '';
  const qKey = (id) => `${S.CARDS[id]?.name || ''} ${verseName(id)}`.toLowerCase();
  // 28.11.2026 (объявление «хочу эту — отдам одну из этих на выбор»): сначала «Хочешь» — одна тянка; выбрана — её ряд
  // сворачивается до неё самой и кнопки «Сменить» (класс picked, без перерисовки: поиск остаётся), ниже «Отдашь за неё» —
  // до optsMax своих свободных осколков, нажатие ставит и снимает отметку; набрано столько — остальные гаснут. В полосе снизу
  // — стопка предложенных → нужная, «Повесить».
  async function adSheet(rarity) {
    const o = await api('guild/ad/options', { rarity });
    S.gdAd = { rarity, mine: o.mine, want: null, opts: [] };
    drawAd();
  }
  function adDock() {
    const F = S.gdAd, fee = fresh()?.ads?.fees?.[F.rarity], ready = F.want && F.opts.length;
    const slot = (id, t) => `<span class="ux-tr-ds${id ? ' on' : ''}">${id ? face(id) : '<i>?</i>'}<small>${t}</small></span>`;
    const gives = F.opts.length > 1 ? `<span class="ux-tr-ds on"><span class="ux-tr-stk">${F.opts.map((id) => face(id)).join('')}</span><small>${$t('одну из {0}', F.opts.length)}</small></span>`
      : slot(F.opts[0], $t('отдаёшь'));
    const label = ready ? $t('Повесить') : !F.want ? $t('Кого хочешь?') : $t('Что отдашь?');
    return `<div class="ux-tr-dk">${gives}<i class="ux-tr-arr">${ARROW}</i>${slot(F.want, $t('хочешь'))}</div>
      <button class="btn primary ux-tr-go" data-a="gdAdPost" ${ready ? '' : 'disabled'}><span>${label}</span>${fee !== undefined ? `<small>${$t('комиссия {0} при обмене', fmt(fee))}</small>` : ''}</button>`;
  }
  // плитка «отдашь» погашена: это та, что хочешь, или набрано сколько можно; плитка «хочешь» — если она среди предложенных
  // (на старом сервере на выбор одна: нажатие по другой просто меняет её, как раньше)
  const adOff = (F, id, side) => (side === 'give' ? id === F.want || (optsMax() > 1 && F.opts.length >= optsMax() && !F.opts.includes(id)) : F.opts.includes(id));
  function adSync() {
    const F = S.gdAd, root = $('#overlay .ux-tr-sh');
    if (!F || !root) return;
    for (const el of root.querySelectorAll('[data-a="gdAdPick"]')) {
      const id = el.dataset.id, side = el.dataset.side;
      el.classList.toggle('on', side === 'give' ? F.opts.includes(id) : F.want === id);
      el.disabled = adOff(F, id, side);
    }
    root.querySelector('.ux-tr-wsec')?.classList.toggle('picked', !!F.want);
    const n = root.querySelector('.ux-tr-cnt');
    if (n) n.textContent = `${F.opts.length} / ${optsMax()}`;
    const d = root.querySelector('.ux-tr-dock');
    if (d) d.innerHTML = adDock();
  }
  // «Хочешь» свернулся до выбранной: окно листали вниз по длинному ряду — возвращаем к её заголовку (под ним сразу «Отдашь»)
  function adToWant() {
    const sh = $('#overlay .sheet'), sec = sh?.querySelector('.ux-tr-wsec');
    if (!sh || !sec) return;
    const dy = sec.getBoundingClientRect().top - sh.getBoundingClientRect().top - 8;
    if (dy < 0) sh.scrollTop += dy;
  }
  function adFilter() {
    const q = (S.gdAdQ || '').trim().toLowerCase(), root = $('#overlay .ux-tr-sh');
    if (!root) return;
    let n = 0;
    for (const el of root.querySelectorAll('[data-a="gdAdPick"][data-side="want"]')) { const hit = !q || el.dataset.q.includes(q); el.hidden = !hit; if (hit) n++; }
    const none = root.querySelector('.ux-tr-qnone');
    if (none) none.hidden = n > 0;
  }
  function drawAd() {
    const F = S.gdAd;
    if (!F) return;
    const max = optsMax();
    const on = (id, side) => (side === 'give' ? F.opts.includes(id) : F.want === id);
    const tile = (id, side, n = 0) => `<button class="ux-tr-tile${on(id, side) ? ' on' : ''}" data-a="gdAdPick" data-side="${side}" data-id="${id}" data-q="${esc(qKey(id))}"${adOff(F, id, side) ? ' disabled' : ''}>
        ${face(id)}${n ? `<i class="ux-tr-n">×${n}</i>` : ''}<b>${cname(id)}</b>${side === 'want' ? markOf(id) : ''}</button>`;
    // хочу: сначала те, что ещё не открыты, — ближе к открытию первыми; потом открытые
    const wants = S.roster.cards.filter((c) => c.rarity === F.rarity && !c.special)
      .sort((a, b) => Number(!isNew(a.id)) - Number(!isNew(b.id)) || (S.me.cards[b.id]?.shards || 0) - (S.me.cards[a.id]?.shards || 0));
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Объявление на доску')}</h2>
      <div class="tr-rar ux-tr-rar">${RAR.map((r) => `<button class="${F.rarity === r ? 'on' : ''}" data-a="gdAdRarity" data-r="${r}" style="--rc:var(--r-${r})">${S.roster.rarity[r].label}</button>`).join('')}</div>
      <section class="ux-tr-wsec${F.want ? ' picked' : ''}">
        <h3 class="ux-tr-sh-h"><span>${$t('Хочешь')} <small>${$t('одна тянка этой редкости')}</small></span><button class="ux-tr-re" data-a="gdAdReWant">${$t('Сменить')}</button></h3>
        <label class="ux-tr-q">${SEARCH}<input type="search" enterkeyhint="search" placeholder="${$t('Имя или верс')}" value="${esc(S.gdAdQ || '')}" aria-label="${$t('Поиск тянки')}"></label>
        <div class="ux-tr-grid">${wants.map((c) => tile(c.id, 'want')).join('')}</div>
        <p class="ux-tr-none ux-tr-qnone" hidden>${$t('Никого не нашлось')}</p>
      </section>
      <h3 class="ux-tr-sh-h"><span>${max > 1 ? $t('Отдашь за неё') : $t('Отдаёшь')} <small>${max > 1 ? $t('до {0} на выбор — кто откликнется, возьмёт одну', max) : $t('твои свободные осколки')}</small></span>${max > 1 ? `<em class="ux-tr-cnt">${F.opts.length} / ${max}</em>` : ''}</h3>
      ${F.mine.length ? `<div class="ux-tr-grid">${F.mine.map((x) => tile(x.id, 'give', x.n)).join('')}</div>` : `<p class="ux-tr-none">${$t('Свободных осколков этой редкости нет.')}</p>`}
      <div class="ux-tr-dock">${adDock()}</div>`);
    const sh = $('#overlay .sheet');
    sh?.classList.add('qt-sh', 'ux-tr-sh');
    const inp = sh?.querySelector('.ux-tr-q input');
    if (inp && !inp._on) { inp._on = true; inp.addEventListener('input', () => { S.gdAdQ = inp.value; adFilter(); }); }
    adFilter();
  }

  // Подтверждение обмена (п. 10): отклик на объявление или входящее предложение — give приходит мне, want уходит. Под
  // портретами — что изменится: у полученной «2/3 → 3/3 до открытия», «откроется!» или до звезды, у отданной — свободных
  // «12 → 11»; комиссия значком искр и сколько останется. В два нажатия: обмен сразу и стоит искр.
  function askSwap({ give, want, nick, fee, act, id }) {
    const g = gainOf(give), tr = S.me?.cards?.[want]?.tradable ?? 0, left = (S.me?.iskry || 0) - fee;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Обменяться?')}</h2>
      <p class="ux-tr-with">${$t('Обмен с {0}', esc(nick))}</p>
      <div class="ux-tr-ask">
        <div class="ux-tr-as">${face(want, 'big')}<small>${$t('отдашь')}</small><b>${cname(want)}</b><em>${$t('свободных: {0} → {1}', tr, Math.max(0, tr - 1))}</em></div>
        <i class="ux-tr-arr big">${ARROW}</i>
        <div class="ux-tr-as get${g.open || g.star ? ' good' : ''}">${face(give, 'big')}<small>${$t('получишь')}</small><b>${cname(give)}</b><em>${g.t}</em></div>
      </div>
      <div class="ux-tr-cost">${ICO('iskra')}<span><b>${$t('Комиссия {0}', fmt(fee))}</b><small>${$t('с каждого · останется {0}', fmt(Math.max(0, left)))}</small></span></div>
      <div class="btns ux-tr-btns"><button class="btn primary" data-a="${act}" data-id="${id}">${$t('Обменяться')}</button><button class="btn" data-a="closeSheet">${$t('Отмена')}</button></div>`);
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-tr-sh', 'ux-tr-asksh');
  }
  // Отклик на объявление «на выбор» (28.11.2026): то же подтверждение, но справа сначала «?», а ниже — все предложенные
  // плитками (имя и метка, как в окне объявления: «нет · 1/3», «★ 2/5»; каких у автора уже нет — погашены, «уже нет»).
  // Порядок — как у автора, подсказок «что брать» нет: выбирает сам игрок. Нажатие выбирает тянку без перерисовки окна
  // (takeSync): справа встаёт она и что даст её осколок, «Обменяться» загорается. Осталась одна — она и выбрана.
  const getHtml = (id) => (id ? `${face(id, 'big')}<small>${$t('получишь')}</small><b>${cname(id)}</b><em>${gainOf(id).t}</em>`
    : `<span class="ux-tr-pt big ux-tr-q0"><i>?</i></span><small>${$t('получишь')}</small><b>${$t('выбери ниже')}</b>`);
  function takeSheet(a, fee) {
    const opts = optsOf(a), live = opts.filter((id) => !isOut(a, id));
    S.gdTake = { id: a.id, pick: live.length === 1 ? live[0] : null };
    const pick = S.gdTake.pick, tr = S.me?.cards?.[a.want]?.tradable ?? 0, left = (S.me?.iskry || 0) - fee;
    const tile = (id) => `<button class="ux-tr-tile${id === pick ? ' on' : ''}" data-a="gdAdGet" data-id="${id}"${isOut(a, id) ? ' disabled' : ''}>
        ${face(id)}<b>${cname(id)}</b>${isOut(a, id) ? `<i class="ux-tr-mk out">${$t('уже нет')}</i>` : markOf(id)}</button>`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Обменяться?')}</h2>
      <p class="ux-tr-with">${$t('Обмен с {0}', esc(a.by.nick))}</p>
      <div class="ux-tr-ask">
        <div class="ux-tr-as">${face(a.want, 'big')}<small>${$t('отдашь')}</small><b>${cname(a.want)}</b><em>${$t('свободных: {0} → {1}', tr, Math.max(0, tr - 1))}</em></div>
        <i class="ux-tr-arr big">${ARROW}</i>
        <div class="ux-tr-as get${pick && (gainOf(pick).open || gainOf(pick).star) ? ' good' : ''}" id="gd-take-get">${getHtml(pick)}</div>
      </div>
      <h3 class="ux-tr-sh-h"><span>${$t('Получишь одну на выбор')} <small>${$t('нажми на тянку')}</small></span></h3>
      <div class="ux-tr-grid">${opts.map(tile).join('')}</div>
      <div class="ux-tr-cost">${ICO('iskra')}<span><b>${$t('Комиссия {0}', fmt(fee))}</b><small>${$t('с каждого · останется {0}', fmt(Math.max(0, left)))}</small></span></div>
      <div class="btns ux-tr-btns"><button class="btn primary" data-a="gdAdTake" data-id="${a.id}"${pick ? '' : ' disabled'}>${$t('Обменяться')}</button><button class="btn" data-a="closeSheet">${$t('Отмена')}</button></div>`);
    $('#overlay .sheet')?.classList.add('qt-sh', 'ux-tr-sh', 'ux-tr-asksh', 'ux-tr-takesh');
  }
  function takeSync() {
    const T = S.gdTake, root = $('#overlay .ux-tr-takesh');
    if (!T || !root) return;
    for (const el of root.querySelectorAll('[data-a="gdAdGet"]')) el.classList.toggle('on', el.dataset.id === T.pick);
    const g = root.querySelector('#gd-take-get');
    if (g) { g.innerHTML = getHtml(T.pick); g.classList.toggle('good', !!T.pick && !!(gainOf(T.pick).open || gainOf(T.pick).star)); }
    const b = root.querySelector('[data-a="gdAdTake"]');
    if (b) b.disabled = !T.pick;
  }
  // Сценка обмена (п. 13): две карты встают рядом и меняются местами, отданная уходит, полученная улетает во вкладку
  // «Коллекция»; открылась — праздник. Разово, WAAPI; «меньше движения» и .lite — без неё (остаётся строка-плашка)
  function swapScene(gave, got, unlocked) {
    const calm = document.documentElement.classList.contains('lite') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm || !gave || !got) return Promise.resolve();
    const el = document.createElement('div');
    el.className = 'ux-tr-fx';
    el.innerHTML = `<div class="ux-tr-fxc a">${face(gave, 'big')}</div><div class="ux-tr-fxc b">${face(got, 'big')}</div>${unlocked ? `<b class="ux-tr-fxt">${$t('Открыта!')}</b>` : ''}`;
    document.body.append(el);
    const a = el.querySelector('.a'), b = el.querySelector('.b'), t = el.querySelector('.ux-tr-fxt');
    const to = $('.nav [data-t="collection"]')?.getBoundingClientRect(), br = b.getBoundingClientRect();
    const dx = to ? to.left + to.width / 2 - (br.left + br.width / 2) - 70 : 0, dy = to ? to.top + to.height / 2 - (br.top + br.height / 2) : 260;
    sfx('flip');
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1700, fill: 'forwards' });
    a.animate([{ transform: 'translate(-70px, 0) scale(.7)', opacity: 0 }, { transform: 'translate(-70px, 0) scale(1)', opacity: 1, offset: 0.15 },
      { transform: 'translate(0, -46px) scale(.95)', opacity: 1, offset: 0.35 }, { transform: 'translate(150px, 0) scale(.6)', opacity: 0, offset: 0.55 }, { transform: 'translate(150px, 0) scale(.6)', opacity: 0 }],
    { duration: 1700, easing: 'ease-in-out', fill: 'forwards' });
    const fly = b.animate([{ transform: 'translate(70px, 0) scale(.7)', opacity: 0 }, { transform: 'translate(70px, 0) scale(1)', opacity: 1, offset: 0.15 },
      { transform: 'translate(0, 46px) scale(1.05)', opacity: 1, offset: 0.35 }, { transform: 'translate(-70px, 0) scale(1.12)', opacity: 1, offset: 0.55 },
      { transform: 'translate(-70px, 0) scale(1.12)', opacity: 1, offset: 0.68 }, { transform: `translate(${dx}px, ${dy}px) scale(.22)`, opacity: 0.2 }],
    { duration: 1700, easing: 'ease-in-out', fill: 'forwards' });
    if (t) t.animate([{ opacity: 0, transform: 'translateY(8px) scale(.8)' }, { opacity: 0, offset: 0.5 }, { opacity: 1, transform: 'translateY(0) scale(1)', offset: 0.6 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1700, fill: 'forwards' });
    setTimeout(() => { sfx('reward'); if (unlocked) celebrate?.(`var(--r-${S.CARDS[got]?.rarity || 'epic'})`); }, 900);
    return fly.finished.then(() => el.remove(), () => el.remove());
  }

  // Чужой вызов из фонового опроса (duel/inbox, раз в 4 с): g — { n, id, from, mode, rule, nick, photo, avatar, avatarAlt,
  // expiresAt } или null; quiet — показывать окно сейчас нельзя (открыто другое окно, идёт бой). Окно — один раз на вызов
  // и только когда игрок не в чате: в чате вызов и так стоит в ленте карточкой.
  function news(g, quiet = false) {
    if (!inChat() || !S.me?.guild || !g || quiet || S.gdDuelSeen === g.id) return;
    if (chatOn()) { S.gdDuelSeen = g.id; return; }
    S.gdDuelSeen = g.id;
    if (S.gdWait || secLeft(g.expiresAt) < 5) return;
    const duo = g.mode === 'duo';
    openSheet(`<div class="duel-in ux-g-din"><h2>${$t('Вызов в гильдии')}</h2>
      ${g.avatar || g.photo ? `<div class="di-ava">${playerAva({ id: g.from, photo: g.photo, avatar: g.avatar, avatarAlt: g.avatarAlt })}</div>` : ''}
      <p><b>${esc(g.nick)}</b> ${duo ? $t('собирает бой 2 на 2') : g.personal ? $t('вызывает тебя на дружеский бой') : $t('зовёт на дружеский бой')}</p>
      <small class="muted">${esc(modeLabel(g.mode, g.rule))} · ${$t('карты {0}-го уровня', G().duel.level)} · ${$t('без наград')}</small>
      <small class="di-left ux-g-left" data-say="answer" data-until="${g.expiresAt}"></small>
      <div class="btns"><button class="btn" data-a="closeSheet">${$t('Не сейчас')}</button>${duo
        ? `<button class="btn primary" data-a="gdChatOpen">${$t('В чат')}</button>` : `<button class="btn primary" data-a="gdDuelJoin" data-id="${g.id}">${$t('Принять')}</button>`}</div></div>`);
    tickLeft();
    sfx('gift');
    notifyHaptic('success');
  }

  // ---------- действия ----------
  const handlers = {
    gdBoardReload: () => { S.gdBoard = null; render(true); },
    // «?» доски обмена (разбор 19.11.2026, п. 11) — в рисовке окон битвы и магазина: заголовок с плашкой, «Как меняться»
    // плитками, комиссия по редкостям (у гильдии с 6-го уровня — со скидкой), лимиты и «Кто может» строками со значками
    gdTradeHow: () => {
      const cfg = G().trade, tr = S.roster.trade || {}, B = S.gdBoard?.ads, cut = B?.cut || 0, fees = B?.fees || {};
      const pct = Math.round((cfg.perkCut || 0.2) * 100);
      const row = (ic, k, t) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${ic}</i><span><b>${k}</b>${t}</span></div>`;
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="qt-head"><h2>${$t('Обмен в гильдии')}</h2><span class="qt-hsub">${ICO('swap')}<span><b>${$t('Осколки одной редкости, 1 к 1')}</b><small>${$t('обмен проходит сразу')}</small></span></span></div>
        <div class="ux-w-rb"><h4>${$t('Как меняться')}</h4>
          ${row(ICO('note'), $t('Объявление'), (cfg.optsMax || 1) > 1 ? $t('Хочу одну — отдам одну из своих, до {0} на выбор. До {1} объявлений с игрока, висит {2} дн.', cfg.optsMax, cfg.adsMax, cfg.adDays)
    : $t('Отдаю — хочу: до {0} с игрока, висит {1} дн.', cfg.adsMax, cfg.adDays))}
          ${row(ICO('swap'), $t('Отклик'), (cfg.optsMax || 1) > 1 ? $t('Откликнулся — сам выбираешь, что получить, и обмен проходит сразу.') : $t('Откликнулся на чужое — обмен проходит сразу.'))}
          ${row(ICO('letter'), $t('Напрямую'), $t('Из карточки участника в «Составе» — ждёт ответа {0} ч.', tr.expireHours || 48))}</div>
        <div class="ux-w-rb"><h4>${$t('Комиссия — с каждого')}</h4><div class="ux-tr-fees">${RAR.map((r) => `<div style="--rc:var(--r-${r})"><span>${ICO(`rarity-${r}`)}<b>${S.roster.rarity[r].label}</b></span><em>${ICO('iskra')}${fmt(fees[r] ?? tr.fee?.[r] ?? 0)}</em>${cut && tr.fee?.[r] ? `<s>${fmt(tr.fee[r])}</s>` : ''}</div>`).join('')}</div>
          <p class="ux-w-rnote ux-w-rnote2">${cut ? $t('У твоей гильдии {0}-й уровень и выше — комиссия меньше на {1}%.', cfg.perkLevel, pct) : $t('С {0}-го уровня гильдии — меньше на {1}%.', cfg.perkLevel, pct)}</p></div>
        <div class="ux-w-rb"><h4>${$t('Лимиты')}</h4>
          ${row(ICO('calendar'), $t('В день'), $t('{0} обмена — вместе с обменом друзей', tr.perDay || 3))}
          ${row(ICO('rarity-legendary'), 'Legendary', $t('{0} обмен в день', tr.legendaryPerDay || 1))}
          ${row(ICO('rarity-mythic'), 'Mythic', $t('{0} обмен в неделю', tr.mythicPerWeek || 1))}</div>
        <div class="ux-w-rb"><h4>${$t('Кто может')}</h4>
          ${row(ICO('level'), $t('Уровень'), $t('С {0}-го уровня аккаунта — у обоих.', tr.minLevel || 10))}
          ${row(ICO('trophy'), $t('Остров'), $t('Со 2-го острова — у обоих.'))}
          ${row(ICO('guard'), $t('Гильдия'), $t('Оба — от {0} дн. в этой гильдии.', cfg.days))}</div>`);
      $('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh');
    },
    // в чат гильдии: из окна входящего вызова и из итога дружеского боя
    gdChatOpen: () => { closeSheet(); S.tab = 'guild'; S.gdTab = 'chat'; render(); },
    gdDuelOpen: () => { if (inChat()) { S.gdDuelTo = null; duelSheet(); } },
    // «Вызвать на бой» из карточки участника в «Составе» (19.11.2026) — лично ему
    gdDuelTo: (d) => { if (!inChat()) return; S.gdDuelTo = Number(d.id) || null; duelSheet(); },
    gdDuelMode: (d) => {
      if (!(G()?.duel?.modes || []).includes(d.m)) return;
      S.gdNew = { mode: d.m };
      duelSheet();
    },
    gdDuelPost: async () => {
      const N = S.gdNew;
      if (!N) return;
      const to = duelTarget();
      await api('guild/duel/post', { mode: N.mode, ...(to ? { to: to.id } : {}) });
      S.gdDuelTo = null;
      closeSheet();
      startWait();
      chatPoll();
      toast(to ? `${$t('Вызов отправлен: {0}', esc(to.nick))}` : N.mode === 'duo' ? $t('Сбор открыт — ждём троих') : $t('Вызов в чате — ждём соперника'));
    },
    gdDuelJoin: async (d) => {
      const r = await api('guild/duel/join', { id: Number(d.id), ...(d.side ? { side: d.side } : {}) }).catch((e) => {
        // вызова уже нет или место заняли — чат сверяется
        closeSheet();
        if (chatOn()) chatPoll();
        throw e;
      });
      if (r.battle) { stopWait(); startBattle(r.battle); return; }
      if (r.draft) { // «Выбор карт»: вызов принят — открывается поле; что берёт соперник и когда бой, скажет опрос
        startWait();
        draftSheet(r.draft);
        if (chatOn()) chatPoll();
        return;
      }
      closeSheet();
      startWait(); // встал в сбор 2 на 2 — ждём, когда соберутся все четверо
      if (chatOn()) chatPoll();
    },
    // «Выбор карт»: нажали на тянку поля — она выбрана (и показана в строке выбора); вторым нажатием — взята
    gdDraftSel: (d) => {
      const D = S.gdDraft, id = d.id;
      if (!D || D.done || !D.v.pool.includes(id) || dTaken(D, id)) return;
      if (D.sel === id) {
        if (D.v.turn === 'me' && dCan(D, id)) return draftTake(id);
        D.sel = null;
      } else D.sel = id;
      sfx('tap');
      draftSync(D);
    },
    gdDraftTake: () => { const D = S.gdDraft; if (D?.sel) return draftTake(D.sel); },
    gdDuelLeave: async () => {
      await api('guild/duel/leave');
      S.gdLeftAt = Date.now();
      stopWait();
      if (chatOn()) chatPoll();
    },
    gdAdNew: () => { S.gdAdQ = ''; return adSheet(S.gdAd?.rarity || 'epic'); },
    gdAdRarity: (d) => { S.gdAdQ = ''; return adSheet(d.r); },
    // выбор в окне объявления — без перерисовки окна: отметки и полоса снизу (прокрутка и поиск остаются). «Хочешь» — одна
    // (выбрана — ряд свернулся до неё, окно — к её заголовку), «Отдашь» — до optsMax на выбор (старый сервер — одна)
    gdAdPick: (d) => {
      const F = S.gdAd;
      if (!F || (d.side !== 'give' && d.side !== 'want')) return;
      if (d.side === 'want') {
        const was = F.want;
        F.want = was === d.id ? null : d.id;
        F.opts = F.opts.filter((x) => x !== F.want); // одна и та же тянка — и «хочу», и «отдам» — не бывает
        haptic('soft');
        adSync();
        if (F.want && !was) adToWant();
        return;
      }
      if (d.id === F.want) return;
      const max = optsMax(), k = F.opts.indexOf(d.id);
      if (k >= 0) F.opts.splice(k, 1);
      else if (max === 1) F.opts = [d.id];
      else if (F.opts.length < max) F.opts.push(d.id);
      else return;
      haptic('soft');
      adSync();
    },
    // «Сменить» у свернувшегося «Хочешь»: выбор снят, ряд снова целиком (поиск — каким был)
    gdAdReWant: () => {
      const F = S.gdAd;
      if (!F?.want) return;
      F.want = null;
      haptic('soft');
      adSync();
    },
    gdAdPost: async () => {
      const F = S.gdAd;
      if (!F?.want || !F.opts?.length) return;
      // give — первая из предложенных: старый сервер opts не знает и повесит прежнее «отдаю — хочу» с ней
      const ads = await api('guild/ad/post', { want: F.want, give: F.opts[0], opts: F.opts });
      S.gdAd = { rarity: F.rarity };
      closeSheet();
      toast($t('Объявление на доске'));
      if (fresh()) setBoard({ ...fresh(), ads, adsAt: Date.now() }); else load();
    },
    gdAdDrop: async (d) => {
      const ads = await api('guild/ad/drop', { id: Number(d.id) });
      if (fresh()) setBoard({ ...fresh(), ads, adsAt: Date.now() });
    },
    // «Сейчас нельзя · N» — раскрыть или свернуть (п. 4)
    gdTrMore: () => { S.gdTrMore = !S.gdTrMore; patch(); },
    // отклик: одна на выбор — прежнее подтверждение; несколько — окно, где игрок сам выбирает, что получит (takeSheet)
    gdAdAsk: (d) => {
      const B = fresh(), a = B?.ads?.ads.find((x) => x.id === Number(d.id));
      if (!a) return;
      const fee = B.ads.fees[a.rarity];
      if (optsOf(a).length > 1) return takeSheet(a, fee);
      S.gdTake = { id: a.id, pick: optsOf(a)[0] };
      askSwap({ give: optsOf(a)[0], want: a.want, nick: a.by.nick, fee, act: 'gdAdTake', id: a.id });
    },
    // выбор в окне отклика — без перерисовки: отметка, что получишь, кнопка «Обменяться»
    gdAdGet: (d) => {
      const T = S.gdTake;
      if (!T) return;
      T.pick = T.pick === d.id ? null : d.id;
      haptic('soft');
      takeSync();
    },
    gdTradeAsk: (d) => {
      const t = fresh()?.ads?.trades?.incoming.find((x) => x.id === Number(d.id));
      if (t) askSwap({ give: t.give, want: t.want, nick: t.fromNick, fee: t.fee, act: 'gdTradeYes', id: t.id });
    },
    // обмен прошёл — сценка (п. 13), потом строка «+1 тянка»
    gdAdTake: async (d) => {
      const id = Number(d.id), pick = S.gdTake?.id === id ? S.gdTake.pick : null, a = fresh()?.ads?.ads.find((x) => x.id === id);
      if (a && optsOf(a).length > 1 && !pick) return;
      // pick — что выбрал сам (у объявления на выбор без него кнопка не горит); старый сервер его не читает
      const r = await api('guild/ad/take', { id, ...(pick ? { pick } : {}) }).catch((e) => { closeSheet(); load(); throw e; });
      S.gdTake = null;
      closeSheet();
      notifyHaptic('success');
      const { got, gave, unlocked, fee, by, ...ads } = r;
      if (fresh()) setBoard({ ...fresh(), ads, adsAt: Date.now() }); else load();
      walletBump?.(900); // комиссия: страница не перерисовывается — число искр в кошельке докручивается само (28.11.2026)
      swapScene(gave, got, unlocked).then(() => toast(`${$t('Обмен прошёл: +1 {0}{1}', S.CARDS[got]?.name || '', unlocked ? $t(' — открыта!') : '')}`));
    },
    gdTradeYes: async (d) => {
      const t = fresh()?.ads?.trades?.incoming.find((x) => x.id === Number(d.id));
      const r = await api('trade/accept', { id: Number(d.id) }).catch((e) => { closeSheet(); load(); throw e; });
      closeSheet();
      notifyHaptic('success');
      load();
      walletBump?.(900);
      swapScene(r.gave || t?.want, r.got, r.unlocked).then(() => toast(`${$t('Обмен прошёл: +1 {0}{1}', S.CARDS[r.got]?.name || '', r.unlocked ? $t(' — открыта!') : '')}`));
    },
    gdTradeNo: async (d) => { await api('trade/decline', { id: Number(d.id) }).catch(() => {}); load(); },
  };

  // reset — гильдия сменилась или вкладку «Гильдия» открыли заново: доска обмена перечитается
  return { on, inChat, boardHtml, afterRender, handlers, news, modeLabel, chatCard, pinHtml, startWait, waitOn, tick: tickLeft, reset: () => { S.gdBoard = null; },
    // гильдия приехала листанием вкладок (guild.js again, 11.12.2026): открытый «Обмен» остаётся на экране, пока доска
    // перечитывается (новое — на месте, patch), без заготовки на время ответа сервера; открыта другая вкладка — доска
    // остаётся как есть (сверится сама, когда «Обмен» откроют: раз в секунду, если ей больше 15 с), заготовки при входе нет
    again: (t) => { if (t === 'board' && fresh()?.ads) load(); } };
}
