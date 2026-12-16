import { $t, plural as i18nPlural, locale, lang } from '/i18n.js';

// Гильдии, часть «г» (15.11.2026, docs/gildii.md §4 и §9): вкладки «Битва» и «Магазин» страницы гильдии.
// «Битва» — битва гильдий (сервер — game/guild-war.js): расписание, счёт, соперники (кого и сколько раз атаковали,
// кнопка «Атаковать»), свои (кто сколько набрал), лента последних атак, итог и награда. Сам бой — обычный экран боя
// app.js (openBattle), его итог — showWarResult там же.
// «Магазин» (до 17.11.2026 — «Лавка») — жетоны гильдии, сундук недели и вещи за жетоны (сервер — game/guild-loot.js).
// Числа — S.roster.guild (war, chest, shop); нет их (старый сервер) или раздел закрыт игроку (закрытый тест, ключ
// gwar) — вкладок нет. Подключает public/guild.js; обработчики и поля состояния — с приставкой gw.
// Вторая пачка разбора вкладки «Битва» (19.11.2026, хозяин игры: «1 2 3 5 6 7 8 9 11 12 13 14»): окно атаки — разведка
// (команда соперника с guild/war/scout, кто из наших уже бил, «до +8 очков») и выбор слота команды; на строках — кто
// сейчас бьёт кого и «Смотреть» (guild/war/watch — app.js watchBattle); табло живое: счёт докручивается, у набравшей
// стороны «+N», после своего боя очки прилетают из «Твоих атак», ведущая сторона — золотом, под счётом полоса времени
// и награда за победу; «Ход битвы» — график счёта и вся лента атак; защита — «отбито N из M»; между битвами — когда
// следующая, кто попадёт в состав, счёт битв гильдии и сила своей команды; итог — лучший защитник, сильнейший удар,
// разгромы и «Поделиться» картинкой-сторис; «Правила» — «?» в ряду вкладок, легенда списка — в нём.
// Оформление того же дня (хозяин игры: «задизайним вкладку битвы как на других страницах… более стилизованные значки…
// оформление подтянем»): табло — нарисованная сцена, как паспорт профиля и витрина Лавки (visuals/war-board.webp:
// лампочки, шторы, знамёна под значки гильдий, табличка счёта; места — проценты в WAR19C), значки — набор visuals/icons
// (часы, искры, шкатулка вещи, колокол, шпаги, щит, замок, календарь, кубок, огонь), жетон гильдии — свой значок
// (icons/gtoken.webp; до этого — SVG из кода).

// Жетон гильдии — значок набора visuals/icons (Nano Banana Pro, лист «o» в tools/prompts/arena-lobby.md; 19.11.2026,
// «более стилизованные значки»: до этого — монета со звездой SVG из кода)
const TOKEN = '<img class="ux-w-tki" src="/visuals/icons/gtoken.webp?v=2" alt="" width="160" height="160" draggable="false" decoding="async">';

export function createWar(ctx, own) {
  const { S, api, render, openSheet, closeSheet, esc, fmt, toast, now, ICON, playerAva, skel, idle, haptic, sfx, busy, openBattle, fmtLeft, itemIcon, itemLabel } = ctx;
  // полёт награды и праздник итога (разбор вкладки «Битва» 19.11.2026, п. 12) — из app.js (fx), старый app.js — без них
  const { flyTo, celebrate, walletBump } = ctx;
  // вторая пачка разбора: портреты и значки (app.js avatarHtml, IC), слоты команд, тема дня, «Смотреть», сторис итога
  const { avatarHtml, IC, slotName, hasSlots = () => false, mainSlot = () => 0, teamPowerOf, themeTag = () => '', watchBattle, hsArrows = () => '', hsUpdate = () => {}, showStoryImage, loadImg } = ctx;
  const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('lite');
  const { G, tabNow, em, emblemSrc } = own;
  // раскладка текста гильдии (guild.js): плитки с числами, «?» у заголовка и окно со списком правил
  const { facts, qBtn, rulesSheet } = own.text;
  const plural = i18nPlural;
  const tok = (n) => `<span class="ux-w-tk">${TOKEN}${fmt(n)}</span>`;
  const cfg = () => G()?.war || null;
  // вкладки есть, если сервер умеет битвы и раздел игроку открыт
  const on = () => !!cfg() && !!G()?.chest && S.me?.features?.gwar !== false;
  const onWar = () => S.tab === 'guild' && tabNow() === 'war';
  const onShop = () => S.tab === 'guild' && tabNow() === 'shop';
  const local = (t) => new Date(t - (S.offset || 0));
  const whenText = (t) => { const s = local(t).toLocaleString(locale(), { weekday: 'long', hour: '2-digit', minute: '2-digit' }); return s.charAt(0).toUpperCase() + s.slice(1); };
  // значок гильдии 10-го уровня — с золотой каймой, как на её странице
  const crest = (g) => em(g.emblem, G()?.title && g.level >= G().title.level ? 'gold' : '');

  // ---------- загрузка ----------
  // Битва сверяется с сервером раз в 15 с, пока вкладка на экране (в покое — раз в 45 с); страница перерисовывается,
  // только если что-то изменилось. Под открытым окном (подтверждение атаки, награда) новые данные страницу не трогают:
  // она перерисуется, когда окно закроют (stale). Первая загрузка рисуется всегда — на странице в это время заготовка,
  // и остаться ей под окном нельзя: закрытие окна страницу не перерисовывает. Время до конца в разметке обновляется
  // само ([data-gw-until]).
  let lastAt = 0, loading = false, sig = '', stale = false;
  const sheetOpen = () => !!document.querySelector('#overlay .sheet');
  const show = (mine, first) => {
    if (!mine()) return;
    if (first || !sheetOpen()) { stale = false; render(); } else stale = true;
  };
  async function loadWar(quiet = true) {
    if (loading) return;
    loading = true;
    const first = !S.gwV || !!S.gwV.err;
    try {
      const r = await api('guild/war', {}, { silent: quiet });
      lastAt = Date.now();
      const s = JSON.stringify({ ...r, now: 0 });
      const changed = first || s !== sig;
      sig = s;
      S.gwV = r;
      if (changed) show(onWar, first);
    } catch {
      if (first) { S.gwV = { err: true }; show(onWar, true); }
    } finally { loading = false; }
  }
  async function loadLoot(quiet = true) {
    const first = !S.gwLoot || !!S.gwLoot.err;
    try { S.gwLoot = await api('guild/loot', {}, { silent: quiet }); } catch { if (!first) return; S.gwLoot = { err: true }; }
    show(onShop, first);
  }
  function tickLeft() {
    for (const el of document.querySelectorAll('[data-gw-until]')) {
      const t = fmtLeft(Number(el.dataset.gwUntil) - now());
      if (el.textContent !== t) el.textContent = t;
    }
    // полоса времени под счётом (п. 5): сколько битвы осталось; последние finalHours часов — розовая
    for (const el of document.querySelectorAll('[data-gw-bar]')) {
      const [a, b] = el.dataset.gwBar.split(':').map(Number), left = Math.max(0, b - now());
      el.firstElementChild?.style.setProperty('transform', `scaleX(${(left / Math.max(1, b - a)).toFixed(4)})`);
      el.classList.toggle('fin', left <= (cfg().finalHours || 6) * 3600e3);
    }
  }
  setInterval(() => {
    if (!on() || busy()) return;
    const war = onWar();
    if (!war && !onShop()) return;
    if (stale && !sheetOpen()) { stale = false; render(); }
    tickLeft();
    if (war && Date.now() - lastAt > (idle() ? 45e3 : 15e3)) loadWar();
  }, 5000);

  // ---------- вкладка «Битва» ----------
  // главное о битве — тремя плитками (раньше — абзац правил прямо на вкладке); всё остальное — в окне «?»
  const coreFacts = () => { const c = cfg(); return facts([[c.attacks, `${plural(c.attacks, 'атака', 'атаки', 'атак')} ${$t('у каждого')}`], [`+${c.koPoint}`, $t('за выбитую тянку')], [`+${c.winPoints}`, $t('за победу в бою')]]); };
  const pips = (n, max) => `<i class="ux-w-pips" aria-label="${$t('атак по сопернику: {0} из {1}', n, max)}">${Array.from({ length: max }, (_, i) => `<b class="${i < n ? 'on' : ''}"></b>`).join('')}</i>`;
  const face = (p) => `<div class="ava${p.frame ? ` pf pf-${p.frame}` : ''}">${playerAva(p.bot ? { id: null, avatar: p.avatar } : p)}</div>`;
  // Сколько раз наша гильдия может бить одного соперника: у гильдий разного размера предел свой (w.limit — сервер
  // считает его по размерам; старый сервер его не шлёт — тогда общий perTarget). До четырёх — точками, больше — числом:
  // двенадцать против четырёх — это девять атак по сопернику, девять точек в строку не помещаются.
  const limitOf = (w) => w?.limit ?? cfg().perTarget;
  const hitsHtml = (n, max) => (max <= 4 ? pips(n, max) : `<span class="ux-w-hitn">${$t('· атак {0} из {1}', n, max)}</span>`);
  // Строка соперника (разбор вкладки 19.11.2026, п. 5: «без восьми одинаковых „Атаковать“»): вся строка — касание
  // (окно атаки), справа — значок шпаг; кого бить уже нельзя — без касания и тише, по кому атаки кончились — «закрыт»
  // и в конце списка (themList)
  const SWORDS_IMG = '<img src="/visuals/icons/swords.webp?v=2" alt="" width="160" height="160" draggable="false">';
  // значки набора visuals/icons: «Смотреть» — глаз (лист «n»), защита — щит (guard, лист «h»)
  const ICN = (n) => `<img src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" draggable="false" decoding="async">`;
  const watchBtn = (bid) => `<button class="btn ux-w-wbtn" data-a="gwWatch" data-bid="${esc(bid)}">${ICN('watch')}<span>${$t('Смотреть')}</span></button>`;
  // идёт бой нашего (п. 3, 8): своему — «идёт твой бой», остальным — кто бьёт и «Смотреть». В строке списка — отдельной
  // строкой под ником на всю ширину (liveBar): справа от ника «Смотреть» съедала место, и ник с силой уходили в многоточие
  const liveLine = (lv, me) => `<div class="ux-w-lv"><i aria-hidden="true"></i><span>${me ? $t('идёт твой бой') : lv ? $t('идёт бой · {0}', esc(lv)) : $t('идёт бой')}</span></div>`;
  const liveBar = (lv, me, bid) => `<div class="ux-w-lvb">${liveLine(lv, me)}${bid ? watchBtn(bid) : ''}</div>`;
  const MAXP = () => cfg().koPoint * 5 + cfg().winPoints;
  // Оформление списка 19.11.2026 (хозяин игры прислал снимок списка: «и это место тоже задизайни»): строка — карточка, как
  // «Твои атаки». У соперника — номер по силе в углу авы (1 — сильнейший), сила значком Красоты, точки атак по нему, справа
  // лучший удар по нему тем же языком, что «Твои атаки» и лента (корона — победа, огонь — разгром, камешки — выбитые; у
  // старого сервера без top — только очки) и круглая кнопка со шпагами; закрыт — замок
  const pwHtml = (n) => `<span class="ux-w-pw" role="img" aria-label="${$t('сила {0}', fmt(n || 0))}">${ICN('beauty')}${fmt(n || 0)}</span>`;
  function themRow(p, w, rank) {
    const lim = limitOf(w), shut = p.hits >= lim, tap = w.active && p.can;
    const lv = w.active && p.live ? liveBar(p.live.nick, p.live.me, p.live.bid) : '';
    const t = p.top !== undefined ? p.top : p.best >= 0 ? { pts: p.best, kos: null, win: false } : null;
    const wipe = !!t && t.pts >= MAXP();
    const best = t ? `<span class="ux-w-tb${t.win ? ' win' : ''}${wipe ? ' wipe' : ''}" role="img" aria-label="${$t('лучшая атака: +{0}', t.pts)}"><b>${wipe ? ICN('flame') : t.win ? ICN('crown-tiara') : ''}+${t.pts}</b>${gems(t.kos)}</span>` : '';
    const end = !w.active ? '' : shut ? `<span class="ux-w-shut">${ICN('lock')}<span>${$t('закрыт')}</span></span>` : `<i class="ux-w-atk${tap ? '' : ' off'}" aria-hidden="true">${SWORDS_IMG}</i>`;
    return `<div class="ux-g-m ux-w-row them${shut ? ' shut' : ''}${tap ? ' tap' : ''}${lv ? ' lv' : ''}"${tap ? ` data-a="gwAsk" data-id="${p.id}" role="button" aria-label="${$t('Атаковать: {0}', esc(p.nick))}"` : ''}>
      <div class="ux-w-face">${face(p)}${rank ? `<i class="ux-w-rk" role="img" aria-label="${$t('место по силе: {0}', rank)}">${rank}</i>` : ''}</div>
      <div class="grow"><div class="ux-g-nick"><span>${nk(p.nick)}</span></div><div class="ux-w-meta">${pwHtml(p.power)}${hitsHtml(p.hits, lim)}</div></div>
      ${best}${end}${lv}</div>`;
  }
  // список соперников — по силе (номер в углу авы — место по силе), закрытые — в конце
  const byPower = (list) => list.slice().sort((a, b) => (b.power || 0) - (a.power || 0));
  const themList = (w) => byPower(w.them.members).sort((a, b) => (a.hits >= limitOf(w)) - (b.hits >= limitOf(w)));
  const rankMap = (w) => new Map(byPower(w.them.members).map((p, i) => [p.id, i + 1]));
  // Участие гильдии (п. 4): сколько наших уже атаковали и сколько атак осталось; главе и заместителям — «Напомнить»
  // (guild/war/remind: строка в чат и бот тем, у кого остались атаки), после — когда снова можно
  function partHtml(w) {
    const A = cfg().attacks, us = w.us.members;
    const done = us.filter((p) => p.pts.length > 0).length, left = us.reduce((s, p) => s + Math.max(0, A - p.pts.length), 0);
    const lag = us.some((p) => !p.me && p.pts.length < A);
    const rem = !w.remind || !lag ? '' : now() >= w.remind.next ? `<button class="btn ux-w-rem" data-a="gwRemind">${ICN('bell')}<span>${$t('Напомнить')}</span></button>`
      : `<small class="ux-w-remt">${$t('напомнили · снова через {0}', fmtLeft(w.remind.next - now()))}</small>`;
    return `<div class="ux-w-part"><div class="grow"><div class="ux-w-pbar"><i style="transform:scaleX(${(done / Math.max(1, us.length)).toFixed(3)})"></i></div>
      <span>${$t('атаковали {0} из {1} · атак осталось {2}', done, us.length, left)}</span></div>${rem}</div>`;
  }
  // Лучшие в битве (п. 12): трое наших с наибольшей суммой очков, первый — MVP
  function bestHtml(w) {
    const best = w.us.members.map((p) => ({ p, s: p.pts.reduce((t, x) => t + (x || 0), 0) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3);
    if (!best.length) return '';
    return `<div class="ux-w-best"><small>${$t('Лучшие в битве')}</small><div class="ux-w-bl">${best.map(({ p, s }, i) => `<div class="ux-w-bp${i ? '' : ' mvp'}"><span class="ava">${playerAva(p)}</span>${i ? '' : '<em>MVP</em>'}<b>${esc(p.nick)}</b><small>${s} ${plural(s, 'очко', 'очка', 'очков')}</small></div>`).join('')}</div></div>`;
  }
  // Итог битвы показывается праздником один раз (п. 12): лента «Победа» впечатывается, при победе — конфетти и звук;
  // какую битву игрок уже видел — localStorage (нет его — праздник при каждом входе, но без поломок)
  const seenKey = () => `uwuWarSeen:${S.me?.id || 0}`;
  const seenWar = () => { try { return Number(localStorage.getItem(seenKey())) || 0; } catch { return 0; } };
  const markWar = (id) => { try { localStorage.setItem(seenKey(), String(id)); } catch {} };
  // строка своего (оформление 19.11.2026): атаки — фишками, как «Твои атаки» в малом: победа — корона, разгром — огонь и
  // золотая кайма, идёт — мятная «бой», не сделана — пунктир; у старого сервера без res — только очки
  function usRow(p) {
    const res = p.res || p.pts.map((pts) => ({ pts, win: false, kos: null }));
    const cell = (a) => {
      if (!a) return '<b class="ux-w-pt none">—</b>';
      if (a.pts === null) return `<b class="ux-w-pt live">${$t('бой')}</b>`;
      const wipe = a.pts >= MAXP();
      return `<b class="ux-w-pt${a.win ? ' win' : ''}${wipe ? ' top' : ''}">${wipe ? ICN('flame') : a.win ? ICN('crown-tiara') : ''}+${a.pts}</b>`;
    };
    // защита (п. 7): сколько атак соперника на участника и сколько из них отбито
    const def = p.def?.n ? `<span class="ux-w-dfc">${ICN('guard')}${$t('отбито {0} из {1}', p.def.held, p.def.n)}</span>` : '';
    return `<div class="ux-g-m ux-w-row us${p.me ? ' me' : ''}${p.live ? ' lv' : ''}"><div class="ux-w-face">${face(p)}</div>
      <div class="grow"><div class="ux-g-nick"><span>${nk(p.nick)}</span>${p.me ? `<i class="ux-g-role">${$t('ты')}</i>` : ''}</div><div class="ux-w-meta">${pwHtml(p.power)}${def}</div></div>
      <span class="ux-w-pts">${Array.from({ length: cfg().attacks }, (_, i) => cell(res[i])).join('')}</span>${p.live ? liveBar(null, false, p.live.bid) : ''}</div>`;
  }
  const feedRow = (a) => `<div class="ux-w-feed ${a.us ? 'us' : 'them'}"><span>${esc(a.by)} → ${esc(a.to)}</span><b>${a.win ? ICON.crown : ''}+${a.pts}</b></div>`;
  function rewardLine(r) {
    const parts = [tok(r.tokens), `<span class="ux-w-tk">${ICN('iskra')}${fmt(r.iskry)}</span>`];
    if (r.item >= 1) parts.push(`<span class="ux-w-tk">${ICN('jewelbox')}${$t('вещь')}</span>`); else if (r.item > 0) parts.push(`<span class="ux-w-tk">${ICN('jewelbox')}${$t('вещь — {0}%', Math.round(r.item * 100))}</span>`);
    return parts.join('');
  }
  const agoText = (t) => {
    const d = now() - (t || 0);
    if (d < 60e3) return $t('только что');
    if (d < 3600e3) return `${$t('{0} мин назад', Math.floor(d / 60e3))}`;
    if (d < 86400e3) return `${$t('{0} ч назад', Math.floor(d / 3600e3))}`;
    return `${$t('{0} дн. назад', Math.floor(d / 86400e3))}`;
  };
  // Полоса времени под счётом (п. 5): сколько битвы осталось; последние finalHours часов — розовая. Дальше её ведёт tickLeft
  const timeBar = (w) => {
    const left = Math.max(0, w.endsAt - now()), fin = left <= (cfg().finalHours || 6) * 3600e3;
    return `<div class="ux-w-tbar${fin ? ' fin' : ''}" data-gw-bar="${w.startsAt}:${w.endsAt}"><i style="transform:scaleX(${(left / Math.max(1, w.endsAt - w.startsAt)).toFixed(4)})"></i></div>`;
  };
  // Награда на виду (п. 13): пока идёт битва — что даст победа (раньше — только в «Правилах»)
  const stakeHtml = () => (cfg().win ? `<div class="ux-w-stake"><small>${$t('За победу')}</small>${rewardLine(cfg().win)}</div>` : '');
  // Живое табло (п. 5): счёт — числа data-k/data-v (их докручивает fx.countUps при каждой отрисовке), у набравшей стороны
  // всплывает «+N»; после своего боя (законченных своих атак стало больше, чем было на табло в прошлый раз) очки последней
  // прилетают из «Твоих атак» в счёт — и после «К битве», и после «Закрыть». Что было на табло — seenScore (поле модуля:
  // общее состояние S страниц не делит, test/handlers.test.js). Движение разовое; в .lite и при «меньше движения» — без него.
  let seenScore = null;
  function scoreFx(w) {
    const prev = seenScore && seenScore.id === w.id ? seenScore : null;
    const done = (w.me?.attacks || []).filter((a) => a.pts !== null);
    seenScore = { id: w.id, a: w.us.score, b: w.them.score, mine: done.length };
    const fly = prev && done.length > prev.mine ? done[done.length - 1] : null;
    const da = prev ? w.us.score - prev.a : 0, db = prev ? w.them.score - prev.b : 0;
    if (calm() || (!fly && da <= 0 && db <= 0)) return;
    setTimeout(() => {
      if (!onWar()) return;
      const sc = document.querySelectorAll('.ux-w-score > b');
      if (sc.length < 2) return;
      if (fly && fly.pts > 0) flyPts(fly.pts, sc[0]); else if (da > 0) plusPop(sc[0], da, 'us');
      if (db > 0) plusPop(sc[1], db, 'them');
    }, 60);
  }
  function plusPop(el, n, side) {
    const t = document.createElement('i');
    t.className = `ux-w-plus ${side}`;
    t.textContent = `+${n}`;
    el.append(t);
    setTimeout(() => t.remove(), 1300);
  }
  function flyPts(n, to) {
    const cells = [...document.querySelectorAll('.ux-w-my .ux-w-ma.done')], from = cells[cells.length - 1];
    if (!from) { plusPop(to, n, 'us'); return; }
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const el = document.createElement('i');
    el.className = 'ux-w-fly';
    el.textContent = `+${n}`;
    el.style.left = `${a.left + a.width / 2}px`;
    el.style.top = `${a.top + a.height / 2}px`;
    document.body.append(el);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    from.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
    el.animate([{ transform: 'translate(-50%, -50%) scale(.6)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1.15)', opacity: 1, offset: 0.22 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.85)`, opacity: 1 }], { duration: 760, easing: 'cubic-bezier(.45, 0, .2, 1)' })
      .finished.then(() => { el.remove(); if (to.isConnected) { to.classList.remove('ux-w-hit'); void to.offsetWidth; to.classList.add('ux-w-hit'); } }, () => el.remove());
  }

  // Ход битвы (п. 6; оформление — 19.11.2026: «давай ход битвы покрасивее оформим», потом «давай график оформим более понятно
  // и красиво и сделаем чтоб ход боя раскрывался по нажатию» — раскрывается лента целиком). Сверху — «экран» с графиком счёта
  // на всю битву: в шапке обе гильдии со своим счётом и строка «кто впереди и на сколько»; слева шкала очков, по оси — начало,
  // конец и, пока битва идёт, «сейчас» (будущее притушено); под линиями заливка, на концах точки; под графиком — полоса «Кто был
  // впереди» в цвет лидера по времени (вместо корон на смене лидера: их не понимали без подписи). Счёт — как на табло: у гильдий
  // разного размера очки на участника (sideScore на сервере). Ниже — лента атак, свёрнутая строкой «Все атаки · N» с последней
  // атакой; нажатие раскрывает и сворачивает (S.gwLogOpen, на всю игру). Лента двусторонняя: наши атаки слева, соперника
  // справа, на золотой оси — время и заголовки дней; карточка — ава атакующего (по byId из us/them.members), кого бил, выбитые
  // камешками и очки: победа — короной, разгром (атака на все очки) — огнём и золотой каймой. Свежие сверху, идущие бои
  // наших — первыми, с «Смотреть». Движение одно — лента въезжает при раскрытии.
  const gems = (k) => (k === null || k === undefined ? '' : `<i class="ux-w-gems" role="img" aria-label="${$t('выбито {0} из 5', k)}">${Array.from({ length: 5 }, (_, i) => `<b class="${i < k ? 'on' : ''}"></b>`).join('')}</i>`);
  const hhmm = (t) => local(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const dayKeyOf = (t) => { const d = local(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const dayName = (t) => {
    const k = dayKeyOf(t);
    if (k === dayKeyOf(now())) return $t('Сегодня');
    if (k === dayKeyOf(now() - 86400e3)) return $t('Вчера');
    const d = local(t).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    return d.charAt(0).toUpperCase() + d.slice(1);
  };
  const miniAva = (p) => `<span class="ava">${p ? playerAva(p.bot ? { id: null, avatar: p.avatar } : p) : ''}</span>`;
  // ник в узкой карточке переносится по подчёркиванию («Тралалеро_<wbr>Тралала»), не длиннее двух строк
  const nk = (s) => esc(s).replace(/_/g, '_<wbr>');
  const facesOf = (w) => new Map([...w.us.members, ...w.them.members].map((p) => [p.id, p]));
  function tlCard(a, faces) {
    const wipe = a.pts >= MAXP();
    return `<div class="ux-w-tc${wipe ? ' wipe' : ''}"><div class="ux-w-tch">${miniAva(faces.get(a.byId))}<b>${nk(a.by)}</b></div>
      <div class="ux-w-tct">→ ${nk(a.to)}</div>
      <div class="ux-w-tcf">${gems(a.kos)}<em class="ux-w-tcp">${wipe ? ICN('flame') : a.win ? ICN('crown-tiara') : ''}+${a.pts}</em></div>
      ${a.forced ? `<small class="ux-w-ai">${$t('доиграл ИИ')}</small>` : ''}</div>`;
  }
  const tlItem = (a, faces) => `<div class="ux-w-ti ${a.us ? 'us' : 'them'}">${a.us ? tlCard(a, faces) : '<span></span>'}<time>${hhmm(a.at)}</time>${a.us ? '<span></span>' : tlCard(a, faces)}</div>`;
  const tlLive = (x, faces) => `<div class="ux-w-ti us live"><div class="ux-w-tc"><div class="ux-w-tch">${miniAva(faces.get(x.byId))}<b>${nk(x.by)}</b></div>
      <div class="ux-w-tct">→ ${nk(x.to)}</div>${liveLine(null, false)}${x.bid ? watchBtn(x.bid) : ''}</div><time class="ux-w-tlive" aria-hidden="true"></time><span></span></div>`;
  const dayTime = (t) => local(t).toLocaleString(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  // круглый шаг шкалы: около четырёх делений до верха (1, 2, 5, 10, 20, 50…), верх — ближайшее деление над счётом
  const niceStep = (m) => { const raw = Math.max(1, m) / 4, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p; return (n <= 1.2 ? 1 : n <= 2.5 ? 2 : n <= 6 ? 5 : 10) * p; };
  function chartHtml(w, log) {
    const t0 = w.startsAt, t1 = Math.max(w.endsAt, t0 + 60e3), tn = w.active ? Math.min(Math.max(now(), t0), t1) : t1;
    const A = cfg().attacks, nU = w.us.members.length, nT = w.them.members.length, k = w.k || A * Math.min(nU, nT);
    const norm = (sum, n) => (A * n > k ? Math.round((sum * k) / (A * n)) : sum);
    const xOf = (t) => Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
    let su = 0, st = 0, cur = 0, from = 0;
    const pu = [[0, 0]], pt = [[0, 0]], seg = [];
    for (const a of log) {
      const x = xOf(a.at);
      if (a.us) { su += a.pts; pu.push([x, norm(su, nU)]); } else { st += a.pts; pt.push([x, norm(st, nT)]); }
      const l = Math.sign(norm(su, nU) - norm(st, nT));
      if (l !== cur) { if (x > from) seg.push({ a: from, b: x, l: cur }); from = x; cur = l; }
    }
    const eu = w.active ? norm(su, nU) : w.us.score, et = w.active ? norm(st, nT) : w.them.score, xn = xOf(tn);
    pu.push([xn, eu]); pt.push([xn, et]);
    if (xn > from) seg.push({ a: from, b: xn, l: Math.sign(eu - et) });
    const maxV = Math.max(1, ...pu.map((q) => q[1]), ...pt.map((q) => q[1]));
    let step = niceStep(maxV);
    while (Math.ceil((maxV * 1.06) / step) > 5) step *= 2; // не больше пяти делений: подписи шкалы не сливаются
    const top = Math.max(step, Math.ceil((maxV * 1.06) / step) * step);
    const yt = [];
    for (let v = 0; v <= top; v += step) yt.push(v);
    const VW = 300, VH = 120;
    const X = (x) => +(x * VW).toFixed(1), Y = (y) => +(VH - (y / top) * VH).toFixed(1);
    const line = (pts) => pts.map((q, i) => (i ? `H${X(q[0])}V${Y(q[1])}` : `M0 ${Y(q[1])}`)).join('');
    const area = (pts) => `${line(pts)}V${Y(0)}H0Z`;
    const px = (x) => (x * 100).toFixed(2), py = (y) => ((Y(y) / VH) * 100).toFixed(2);
    const fut = w.active && xn < 1, diff = eu - et, pts = (n) => `${n} ${plural(n, 'очко', 'очка', 'очков')}`;
    const status = diff > 0 ? (w.active ? $t('Мы впереди на {0}', pts(diff)) : $t('Победа с отрывом {0}', pts(diff)))
      : diff < 0 ? (w.active ? $t('Соперник впереди на {0}', pts(-diff)) : $t('Соперник был впереди на {0}', pts(-diff)))
        : w.active ? $t('Пока поровну') : $t('Ничья');
    const side = (cls, g, v) => `<span class="${cls}"><i aria-hidden="true"></i><b>${esc(g.name)}</b><em>${v}</em></span>`;
    return `<div class="ux-w-scr${fut ? ' live' : ''}">
      <div class="ux-w-scrt">${side('us', w.us, eu)}${side('them', w.them, et)}</div>
      <div class="ux-w-scrs ${diff > 0 ? 'us' : diff < 0 ? 'them' : 'eq'}">${status}</div>
      <div class="ux-w-plot">
        <div class="ux-w-yax" aria-hidden="true">${yt.map((v) => `<small style="top:${py(v)}%">${v}</small>`).join('')}</div>
        <div class="ux-w-chart"><svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none" aria-hidden="true">
            ${yt.map((v) => `<path class="${v ? 'gl' : 'g'}" d="M0 ${Y(v)}H${VW}"/>`).join('')}
            ${fut ? `<rect class="fut" x="${X(xn)}" y="0" width="${(VW - X(xn)).toFixed(1)}" height="${VH}"/>` : ''}
            <path class="ar them" d="${area(pt)}"/><path class="ar us" d="${area(pu)}"/><path class="ln them" d="${line(pt)}"/><path class="ln us" d="${line(pu)}"/>
            ${fut ? `<path class="now" d="M${X(xn)} 0V${VH}"/>` : ''}</svg>
          <i class="ux-w-chd them" style="left:${px(xn)}%;top:${py(et)}%"></i><i class="ux-w-chd us" style="left:${px(xn)}%;top:${py(eu)}%"></i></div>
        <span></span><small class="ux-w-leadk">${$t('Кто был впереди')}</small>
        <span></span><div class="ux-w-lead" role="img" aria-label="${$t('Кто был впереди')}">${seg.map((g) => `<i class="${g.l > 0 ? 'us' : g.l < 0 ? 'them' : 'eq'}" style="left:${px(g.a)}%;width:${px(g.b - g.a)}%"></i>`).join('')}</div>
        <span></span>
        <div class="ux-w-chx"><small${fut && xn < 0.22 ? ' class="hid"' : ''}>${esc(dayTime(t0))}</small>${fut ? `<small class="now" style="left:${px(xn)}%">${$t('сейчас')}</small>` : ''}<small${fut && xn > 0.78 ? ' class="hid"' : ''}>${esc(dayTime(t1))}</small></div>
      </div></div>`;
  }
  // Лента атак — свёрнута строкой «Все атаки · N» с последней атакой; нажатие раскрывает и сворачивает её целиком
  function courseHtml(w) {
    if (!w.log) return w.feed.length ? `<div class="panel"><h3>${$t('Последние атаки')}</h3>${w.feed.map(feedRow).join('')}</div>` : ''; // старый сервер
    const lives = w.active ? w.them.members.filter((p) => p.live && !p.live.me)
      .map((p) => ({ by: p.live.nick, byId: w.us.members.find((m) => m.nick === p.live.nick)?.id, to: p.nick, bid: p.live.bid })) : [];
    if (!w.log.length && !lives.length) return '';
    const open = !!S.gwLogOpen, fresh = open && S.gwLogFresh;
    S.gwLogFresh = false;
    const faces = facesOf(w), rows = w.log.slice().reverse(), last = rows[0];
    const all = S.gwAll === w.id, show = all ? rows : rows.slice(0, 8);
    let day = '';
    const items = !open ? '' : show.map((a) => {
      const k = dayKeyOf(a.at), head = k !== day ? `<div class="ux-w-tday"><span>${esc(dayName(a.at))}</span></div>` : '';
      day = k;
      return head + tlItem(a, faces);
    }).join('');
    const btn = `<button class="ux-w-tlbtn${open ? ' on' : ''}" data-a="gwLog" aria-expanded="${open}">${ICN('scroll')}
        <span class="grow"><b>${$t('Все атаки · {0}', rows.length)}</b>${last ? `<small>${$t('последняя: {0} → {1} · +{2} · {3}', esc(last.by), esc(last.to), last.pts, agoText(last.at))}</small>` : ''}</span>
        ${lives.length ? `<em class="ux-w-tllive">${$t('идёт бой: {0}', lives.length)}</em>` : ''}<i class="ux-w-chev" aria-hidden="true"></i></button>`;
    return `<div class="panel ux-w-course"><h3>${$t('Ход битвы')}</h3>${w.log.length ? chartHtml(w, w.log) : ''}
      ${btn}
      ${open ? `<div class="ux-w-tl${fresh ? ' fresh' : ''}"><div class="ux-w-tlh"><span class="us">${esc(w.us.name)}</span><span class="them">${esc(w.them.name)}</span></div>
        ${lives.map((x) => tlLive(x, faces)).join('')}${items}</div>
      ${rows.length > show.length ? `<button class="btn block ux-w-more" data-a="gwAll" data-id="${w.id}">${$t('Показать все · {0}', rows.length)}</button>` : ''}` : ''}</div>`;
  }

  // Разбор итога (п. 12): лучший защитник, сильнейший удар, разгромы (атаки на все очки) — плитками под «Лучшими в битве»
  function sumHtml(w) {
    const our = (w.log || []).filter((a) => a.us);
    const def = w.us.members.filter((p) => p.def?.held > 0).sort((a, b) => b.def.held - a.def.held || a.def.n - b.def.n)[0];
    if (!our.length && !def) return '';
    const top = our.reduce((b, a) => (!b || a.pts > b.pts ? a : b), null), wipes = our.filter((a) => a.pts >= MAXP()).length;
    const list = [];
    if (def) list.push([`${ICN('guard')}<span class="ux-w-fn">${esc(def.nick)}</span>`, $t('лучший защитник · отбито {0}', def.def.held)]);
    if (top) list.push([`${ICN('swords')}<span>+${top.pts}</span>`, $t('сильнейший удар · {0}', esc(top.by))]);
    list.push([`${ICN('flame')}<span>${wipes}</span>`, plural(wipes, 'разгром', 'разгрома', 'разгромов')]);
    return facts(list, 'ux-w-sum');
  }
  const SHARE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M12 3.5L7.5 8M12 3.5L16.5 8M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13"/></svg>';

  // Между битвами (п. 11): когда следующая, что мешает в неё попасть, кто попадёт в состав (заходившие за activeDays
  // дней — цветные, остальные серые), счёт битв гильдии с последними итогами и сила основной команды со ссылкой в «Команду»
  const rosFace = (p) => `<span class="ux-w-rf${p.on ? '' : ' off'}" role="img" aria-label="${esc(p.nick)}${p.on ? '' : ` · ${$t('не в составе')}`}"><span class="ava">${playerAva(p)}</span><small>${esc(p.nick)}</small></span>`;
  function recHtml(h) {
    if (!h || !(h.w + h.l + h.d)) return '';
    const word = { win: $t('Победа'), loss: $t('Поражение'), draw: $t('Ничья') };
    const row = (n, a, b, c) => `${n} ${plural(n, a, b, c)}`;
    const st = h.s && h.s.n >= 2 ? `<em class="ux-w-stk ${h.s.r}">${$t('{0} подряд', h.s.r === 'win' ? row(h.s.n, 'победа', 'победы', 'побед') : h.s.r === 'loss' ? row(h.s.n, 'поражение', 'поражения', 'поражений') : row(h.s.n, 'ничья', 'ничьи', 'ничьих'))}</em>` : '';
    return `<div class="ux-w-rec"><div class="ux-w-rech"><small>${ICN('trophy')}${$t('Битвы гильдии')}</small>${st}</div>
      ${facts([[h.w, plural(h.w, 'победа', 'победы', 'побед'), h.w ? 'ok' : ''], [h.l, plural(h.l, 'поражение', 'поражения', 'поражений')], [h.d, plural(h.d, 'ничья', 'ничьи', 'ничьих')]])}
      ${(h.last || []).slice(0, 3).map((x) => `<div class="ux-w-hr ${x.r}"><b>${word[x.r] || ''}</b><span>${x.a} : ${x.b} · ${esc(x.vs)}${x.mvp ? ` · MVP ${esc(x.mvp.nick)}` : ''}</span><small>${agoText(x.at)}</small></div>`).join('')}</div>`;
  }
  function nextBody(v, label) {
    const lack = lackText(v), ros = v.roster || [], on = ros.filter((x) => x.on).length;
    return `${v.next ? `<div class="ux-w-next ux-w-nx">${ICN('calendar')}<small>${label}</small><b>${whenText(v.next)}</b><span>${$t('через')} <i data-gw-until="${v.next}">${fmtLeft(v.next - now())}</i></span></div>` : ''}
      ${lack ? `<p class="ux-w-warn">${lack}</p>` : ''}
      ${ros.length ? `<div class="ux-w-ros"><small>${$t('В состав попадут: {0} из {1}', on, ros.length)}</small><div class="ux-w-faces">${ros.map(rosFace).join('')}</div>
        ${on < ros.length && activeDays(v) ? `<small class="ux-w-rosn">${$t('Серые не заходили в игру {0} дн. — в битву не попадут', activeDays(v))}</small>` : ''}</div>` : ''}
      ${recHtml(v.hist)}
      <div class="ux-w-myt">${ICN('team-ok')}<span><small>${$t('Основная команда')}</small><b>${fmt(S.me?.power || 0)}</b></span><button class="btn" data-a="trialTeams" data-i="">${$t('Команда')}</button></div>`;
  }

  // Табло — нарисованная сцена (оформление 19.11.2026): картинка visuals/war-board.webp (3:2) во всю ширину панели,
  // значки гильдий — на знамёнах, имена — на краю сцены под ними, счёт — в табличке посередине; места — проценты
  // картинки (переменные --w-* в WAR19C). Нет битвы — та же сцена: своя гильдия слева, «?» справа, в табличке — когда начало.
  const HERO_BG = '<img class="ux-w-hbg" src="/visuals/war-board.webp?v=1" alt="" width="1200" height="800" decoding="async" draggable="false">';
  const heroSide = (g, cls, extra = '') => `<div class="ux-w-hs ${cls}">${crest(g)}<span class="ux-w-hn"><b>${esc(g.name)}</b>${extra}</span></div>`;
  const mystery = `<i class="ux-g-em ux-w-q" aria-hidden="true">?</i>`;

  // Под счётом — только когда людей в гильдиях разное число: счёт тогда не сумма, а очки на участника
  const sizeNote = (w) => {
    const a = w.us.members.length, b = w.them.members.length;
    return a === b ? '' : `<small class="ux-w-k">${$t('людей {0} и {1}: счёт — очки на участника', a, b)}</small>`;
  };
  // Сколько дней до начала битвы участник должен был заходить в игру, чтобы попасть в её состав (старый сервер
  // такого правила не знает — 0)
  const activeDays = (v) => v?.rules?.activeDays || 0;
  // Почему гильдия не попадёт в следующую битву (пустая строка — попадёт): людей мало — или всего, или тех, кто
  // заходил за последние дни (в состав битвы идут только они)
  function lackText(v) {
    const days = activeDays(v);
    return v.count < v.need ? $t('В битве участвуют гильдии от {0} человек — в твоей {1}.', v.need, v.count)
      : days && v.active < v.need ? $t('В битве участвуют гильдии, где за {0} дн. в игру заходили от {1} человек, — в твоей {2}.', days, v.need, v.active) : '';
  }
  // Битвы пока нет: когда следующая, что мешает в неё попасть (если мешает) и три главных числа. Правила — по «?».
  function waitHtml(v) {
    const g = S.guild?.guild;
    const hero = g ? `<div class="ux-w-hero wait">${HERO_BG}${heroSide(g, 'l')}
        <div class="ux-w-hplq">${v.next ? `<small>${$t('через')}</small><b data-gw-until="${v.next}">${fmtLeft(v.next - now())}</b>` : '<b>?</b>'}</div>
        <div class="ux-w-hs r">${mystery}<span class="ux-w-hn"><b>${$t('соперник')}</b></span></div></div>` : '';
    return `<div class="panel ux-w-wait">${hero}
        <h3>${$t('Битва гильдий')}${qBtn('gwRules')}</h3>
        ${nextBody(v, $t('Следующая битва'))}
        ${coreFacts()}
        ${lackText(v) ? '' : `<p class="small muted">${$t('Соперник — гильдия близкой силы или боты.')}</p>`}
      </div>`;
  }
  function warHtml() {
    const v = S.gwV;
    if (!v) { loadWar(false); return skel('rows'); }
    if (v.err) return `<div class="panel"><p class="muted">${$t('Не получилось загрузить битву.')}</p><button class="btn block" data-a="gwReload">${$t('Обновить')}</button></div>`;
    const w = v.war;
    if (!w) return waitHtml(v);
    const seg = S.gwSeg === 'us' ? 'us' : 'them';
    const res = { win: $t('Победа!'), loss: $t('Поражение'), draw: $t('Ничья') }[w.result] || '';
    const me = w.me;
    // «Твои атаки» (оформление 19.11.2026: «вот эту плашку лучше оформи и корона улетела куда-то» — корона висела абсолютом
    // над углом ячейки и вылезала за плашку): каждая атака — карточка. Сделанная — очки крупно, победа — корона рядом с числом,
    // разгром — огонь и золотая кайма, ниже кого бил и выбитые камешками; идущая — мятная, «Вернуться»; свободная — пунктиром.
    // В шапке — сколько сделано и сколько очков они принесли
    const myAttack = (a, i) => {
      const n = `<small>${$t('Атака {0}', i + 1)}</small>`;
      // свободная в идущей битве — кнопка: как «В бой», ведёт к списку соперников
      if (!a) return w.active && me.left > 0 && !me.live ? `<button class="ux-w-ma free" data-a="gwGo">${n}${ICN('swords')}<span>${$t('свободна')}</span></button>`
        : `<div class="ux-w-ma free">${n}${ICN('swords')}<span>${w.active ? $t('свободна') : $t('не сделана')}</span></div>`;
      if (a.pts === null) return `<div class="ux-w-ma live">${n}<span class="ux-w-mal">${$t('идёт бой')}</span><span class="to">→ ${nk(a.to)}</span>${me.live ? `<button class="btn primary ux-w-mab" data-a="battleResume">${$t('Вернуться')}</button>` : ''}</div>`;
      const wipe = a.pts >= MAXP();
      return `<div class="ux-w-ma done${a.win ? ' win' : ''}${wipe ? ' wipe' : ''}">${n}<b aria-label="${a.win ? $t('победа') : ''}">${wipe ? ICN('flame') : a.win ? ICN('crown-tiara') : ''}+${a.pts}</b><span class="to">→ ${nk(a.to)}</span>${gems(a.kos)}</div>`;
    };
    const myPts = me.attacks.reduce((t, a) => t + (a.pts || 0), 0), myDone = me.attacks.filter((a) => a.pts !== null).length;
    const myHead = myDone >= cfg().attacks ? $t('все сделаны · +{0}', myPts) : myDone ? $t('сделано {0} из {1} · +{2}', myDone, cfg().attacks, myPts) : $t('сделано 0 из {0}', cfg().attacks);
    const mine = me.in
      ? `<div class="ux-w-my"><div class="ux-w-myh">${ICN('swords')}<b>${$t('Твои атаки')}</b><small>${myHead}</small></div>
          <div class="ux-w-mys" style="--n:${cfg().attacks}">${Array.from({ length: cfg().attacks }, (_, i) => myAttack(me.attacks[i], i)).join('')}</div></div>`
      : `<div class="ux-w-mine"><small>${me.why === 'idle' ? $t('Ты не заходил {0} дн. перед началом — в этой битве не участвуешь.', activeDays(v)) : $t('Ты вступил после начала — в этой битве не участвуешь.')}</small></div>`;
    // своя защита (п. 7): сколько раз соперник бил основную команду игрока и сколько отбито
    const mdef = me.in && me.def?.n ? `<div class="ux-w-mdef">${ICN('guard')}<span>${$t('Тебя атаковали: {0} · отбито: {1}', me.def.n, me.def.held)}</span></div>` : '';
    // главное действие — на табло (п. 3): атаки есть — крупная «В бой», она ведёт к списку соперников
    const go = w.active && me.in && !me.live && me.left > 0
      ? `<button class="btn primary block ux-slash ux-hot ux-w-go" data-a="gwGo"><span>${$t('В бой')}</span><em>${$t('атак осталось: {0}', me.left)}</em></button>` : '';
    // итог — лентой; первый показ — праздник (один раз на битву)
    const fresh = !w.active && !!w.result && seenWar() !== w.id;
    if (fresh) {
      markWar(w.id);
      setTimeout(() => { if (!onWar()) return; if (w.result === 'win') { celebrate?.('#ffd36b'); sfx('win'); } else sfx('reward'); }, 380);
    }
    const ribbon = !w.active && w.result ? `<div class="ux-w-ribbon ${w.result}${fresh && !calm() ? ' fresh' : ''}"><span><b>${res}</b></span></div>` : '';
    const reward = !w.active && w.reward
      ? `<div class="ux-w-rw">${w.reward.claimed ? `<small>${$t('Награда получена')}</small>` : `<div class="ux-w-rwl">${rewardLine(w.reward)}</div><button class="btn primary block ux-slash ux-hot" data-a="gwClaim"><span>${$t('Забрать награду')}</span></button>`}</div>`
      : !w.active && me.in ? `<div class="ux-w-rw"><small>${$t('Ты не атаковал — награды нет.')}</small></div>` : '';
    // итог — картинкой-сторис (п. 12); без картинки и без своего app.js — без кнопки
    const share = !w.active && w.result && showStoryImage && loadImg ? `<button class="btn block ux-w-shr" data-a="gwShare">${SHARE_SVG}<span>${$t('Поделиться итогом')}</span></button>` : '';
    // ведущая сторона — золотом, отстающая — тише (п. 5); числа докручивает fx.countUps
    const lead = (a, b) => (a > b ? 'lead' : a < b ? 'trail' : '');
    scoreFx(w);
    return `<div class="panel ux-w-board${w.result ? ` ${w.result}` : ''}">
        <div class="ux-w-hero">${HERO_BG}${ribbon}
          ${heroSide(w.us, 'l')}
          <div class="ux-w-score${Math.max(w.us.score, w.them.score) >= 100 ? ' wide' : ''}"><b class="${lead(w.us.score, w.them.score)}" data-k="gwa${w.id}" data-v="${w.us.score}">${w.us.score}</b><i>:</i><b class="${lead(w.them.score, w.us.score)}" data-k="gwb${w.id}" data-v="${w.them.score}">${w.them.score}</b></div>
          ${heroSide(w.them, 'r', w.them.bot ? `<small>${$t('боты')}</small>` : '')}
        </div>
        <div class="ux-w-meta">${w.active ? `${ICN('clock')}${$t('до конца')} <i data-gw-until="${w.endsAt}">${fmtLeft(w.endsAt - now())}</i>` : ''}${sizeNote(w)}</div>
        ${w.active ? `${timeBar(w)}${stakeHtml()}${partHtml(w)}` : ''}
        ${mine}${mdef}${go}${w.active ? '' : `${bestHtml(w)}${sumHtml(w)}`}${reward}${share}
      </div>
      ${w.active ? '' : `<div class="panel ux-w-wait ux-w-nextp"><h3>${$t('Следующая битва')}${qBtn('gwRules')}</h3>${nextBody(v, $t('Начало'))}</div>`}
      <div class="tabs ux-w-seg"><button class="${seg === 'them' ? 'on' : ''}" data-a="gwSeg" data-v="them">${ICN('swords')}<span>${$t('Соперники')}</span></button><button class="${seg === 'us' ? 'on' : ''}" data-a="gwSeg" data-v="us">${ICN('guard')}<span>${$t('Наши')}</span></button>${qBtn('gwRules')}</div>
      <div class="panel ux-w-list">${seg === 'us' ? byPower(w.us.members).map(usRow).join('') : ((rk) => themList(w).map((p) => themRow(p, w, rk.get(p.id))).join(''))(rankMap(w))}</div>
      ${courseHtml(w)}`;
  }

  // ---------- окно атаки: разведка и слот команды (п. 1 и 2) ----------
  // Команда соперника — с сервера (guild/war/scout, раз на соперника за открытие вкладки), пока грузится — пустые места.
  // Своя — из слотов команд: по умолчанию тот, которым бил в прошлый раз (сервер помнит — v.slot), иначе основная.
  // Подсказок «кого бить» нет: только то, что есть, — их тянки, кто из наших его уже бил, сила и тема дня.
  const slotOk = (t) => !!t && t.ok !== false && t.ids?.length === 5;
  function askPick() {
    const slots = hasSlots() ? S.me.slots : [S.me.team], main = hasSlots() ? mainSlot() : 0;
    let sel = S.gwSlotSel ?? S.gwV?.slot ?? main;
    if (!slotOk(slots[sel])) sel = slotOk(slots[main]) ? main : slots.findIndex(slotOk);
    return sel < 0 ? { slots, main, sel: null, team: null } : { slots, main, sel, team: sel === main ? S.me.team : slots[sel] };
  }
  const por = (id, o) => {
    const c = S.CARDS[id];
    if (!c) return '<span class="qt-por"><i class="qt-por-a"></i></span>';
    return `<span class="qt-por" style="--rc:var(--r-${c.rarity})" title="${esc(c.name)}">${o.cap ? `<i class="qt-por-cap">${ICON.crown}</i>` : ''}<i class="qt-por-a">${avatarHtml ? avatarHtml(id, o.alt) : ''}</i>${c.style && IC ? `<i class="qt-por-s">${IC(`style-${c.style}`)}</i>` : ''}<b>${fmt(o.beauty || 0)}</b></span>`;
  };
  function askHtml(p) {
    const sc = S.gwScout?.[p.id] || null, pick = askPick();
    const theirs = !sc ? `<div class="qt-pors ux-w-wait5">${'<span class="qt-por"><i class="qt-por-a"></i><b>·</b></span>'.repeat(5)}</div>`
      : sc.team ? `<div class="qt-pors">${sc.team.map((t) => por(t.id, { alt: t.alt, beauty: t.beauty, cap: t.id === sc.captain })).join('')}</div>`
        : `<small class="ux-w-none">${sc.err ? $t('Не получилось загрузить команду') : $t('Команды нет — в бою будет бот его силы')}</small>`;
    const myPow = pick.team ? (pick.sel === pick.main ? S.me.power : pick.team.power || teamPowerOf?.(pick.team.ids) || 0) : 0;
    const thPow = sc?.power || p.power || 0, d = thPow && myPow ? Math.round((myPow / thPow - 1) * 100) : 0;
    const slotsRow = hasSlots() && pick.slots.filter(slotOk).length > 1
      ? `<div class="hs-wrap mid"><div class="qt-slots">${pick.slots.map((t, i) => (t ? `<button class="qt-sl ${i === pick.sel ? 'on' : ''} ${slotOk(t) ? '' : 'no'}" data-a="gwSlot" data-i="${i}" ${slotOk(t) ? '' : 'disabled'}>
          <b>${i === pick.main ? ICON.crown : ''}${esc(slotName ? slotName(t, i) : String(i + 1))}</b><small>${$t('сила {0}', fmt(i === pick.main ? S.me.power : t.power || 0))}</small></button>` : '')).join('')}</div>${hsArrows()}</div>` : '';
    const by = p.by?.length ? `<div class="ux-w-by"><small>${$t('Уже били')}</small>${p.by.map((x) => `<span class="${x.win ? 'win' : ''}">${x.win ? ICON.crown : ''}${esc(x.nick)} · +${x.pts}</span>`).join('')}</div>`
      : `<small class="ux-w-by0">${$t('Из наших его ещё никто не бил')}</small>`;
    return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Атака')}</h2>
      <div class="ux-g-m ux-w-ask">${face(p)}<div class="grow"><div class="ux-g-nick"><span>${esc(p.nick)}</span></div><div class="small muted">${$t('сила {0}', fmt(thPow))}</div></div>
        <span class="ux-w-max"><b>${$t('до +{0}', MAXP())}</b><small>${plural(MAXP(), 'очко', 'очка', 'очков')}</small></span></div>
      <div class="ux-w-tm"><small>${$t('Команда соперника')}</small>${theirs}</div>
      ${by}
      <div class="ux-w-tm mine"><div class="ux-w-tmh"><small>${$t('Твоя команда')}</small>${d ? `<em class="${d > 0 ? 'up' : 'dn'}">${$t('ты {0}', `${d > 0 ? '+' : '−'}${Math.abs(d)}%`)}</em>` : ''}</div>${slotsRow}
        ${pick.team ? `<div class="qt-pors">${pick.team.ids.map((id) => por(id, { beauty: S.me.cards[id]?.stats?.beauty, cap: id === pick.team.captain })).join('')}</div>${themeTag(pick.team.ids)}` : `<small class="ux-w-none">${$t('Собери команду из 5 тянок')}</small>`}</div>
      <div class="btns"><button class="btn" data-a="closeSheet">${$t('Отмена')}</button><button class="btn primary ux-slash ux-hot" data-a="gwAttack" data-id="${p.id}"${pick.team ? '' : ' disabled'}><span>${$t('В бой')}</span></button></div>`;
  }
  let askId = 0;
  function askOpen() {
    const p = S.gwV?.war?.them.members.find((x) => x.id === askId);
    if (!p) return;
    openSheet(askHtml(p));
    document.querySelector('#overlay .sheet')?.classList.add('ux-w-asks');
    hsUpdate();
  }
  async function scout(id) {
    let r;
    try { r = await api('guild/war/scout', { to: id }, { silent: true }); } catch { r = { to: id, team: null, err: true }; }
    (S.gwScout ||= {})[id] = r;
    if (askId === id && document.querySelector('#overlay .ux-w-asks')) askOpen();
  }

  // ---------- сторис итога (п. 12): 720×1280, фон — visuals/story-war.webp (Nano Banana Pro, рисовка театра «vs») ----------
  async function drawStory(w) {
    const W0 = 720, H0 = 1280;
    const cv = document.createElement('canvas'); cv.width = W0; cv.height = H0;
    const x = cv.getContext('2d');
    const [bg, logo, ea, eb] = await Promise.all([loadImg('/visuals/story-war.webp?v=1'), loadImg(lang() === 'en' ? '/visuals/logo-mark.webp' : '/visuals/logo.webp'),
      loadImg(emblemSrc(w.us.emblem)), loadImg(emblemSrc(w.them.emblem))]); // значки гильдий — картинки (19.11.2026)
    try { await Promise.all(['76px "Dela Gothic One"', '800 44px "M PLUS Rounded 1c"', '600 30px "Golos Text"'].map((f) => document.fonts.load(f, $t('UWU Ая')))); } catch {}
    x.fillStyle = '#160b24'; x.fillRect(0, 0, W0, H0);
    if (bg) { const k = Math.max(W0 / bg.width, H0 / bg.height); x.drawImage(bg, (W0 - bg.width * k) / 2, (H0 - bg.height * k) / 2, bg.width * k, bg.height * k); }
    x.textAlign = 'center';
    const text = (t, cx, y, font, color, glow = 'rgba(10,6,16,.85)', blur = 12, max = W0 - 120) => {
      x.font = font; x.fillStyle = color; x.shadowColor = glow; x.shadowBlur = blur;
      x.fillText(String(t), cx, y, max); x.shadowBlur = 0;
    };
    if (logo) { x.shadowColor = 'rgba(10,6,16,.8)'; x.shadowBlur = 18; x.drawImage(logo, (W0 - 280) / 2, 24, 280, 280 * logo.height / logo.width); x.shadowBlur = 0; }
    const res = { win: [$t('Победа!'), '#ffd36b'], loss: [$t('Поражение'), '#ff9ccb'], draw: [$t('Ничья'), '#e9dcff'] }[w.result] || ['', '#fff'];
    text(res[0], W0 / 2, 236, '900 72px "M PLUS Rounded 1c", sans-serif', res[1], res[1], 26);
    text($t('Битва гильдий'), W0 / 2, 286, '700 30px "M PLUS Rounded 1c", sans-serif', '#f1e2ff');
    // Раскладка — по фону (замерено 19.11.2026): ткань знамён — 320–650 px по высоте, середины — 183 и 530 по ширине;
    // светлый круг на сцене — около 975; тёмная полоса — с 1 080. Значки гильдий — на знамёнах, имена — на ткани под
    // ними (длинное — в две строки или ужимается под ширину знамени), счёт — в светлом круге, MVP и свой вклад — на полосе
    const side = (img, name, cx) => {
      if (img) { x.shadowColor = 'rgba(8,4,14,.65)'; x.shadowBlur = 20; x.drawImage(img, cx - 90, 338, 180, 180); x.shadowBlur = 0; }
      x.font = '800 28px "M PLUS Rounded 1c", sans-serif';
      const lines = [];
      for (const wd of String(name).split(' ')) { const last = lines[lines.length - 1]; if (last && x.measureText(`${last} ${wd}`).width <= 180) lines[lines.length - 1] = `${last} ${wd}`; else lines.push(wd); }
      const ls = lines.slice(0, 2);
      ls.forEach((l, i) => text(l, cx, (ls.length > 1 ? 568 : 588) + i * 34, '800 28px "M PLUS Rounded 1c", sans-serif', '#fff7ff', 'rgba(10,6,16,.95)', 10, 184));
    };
    side(ea, w.us.name, 183);
    side(eb, w.them.name, 530);
    x.font = '400 118px "Dela Gothic One", sans-serif';
    x.lineJoin = 'round'; x.lineWidth = 14; x.strokeStyle = '#160b2a';
    x.strokeText(`${w.us.score} : ${w.them.score}`, W0 / 2, 1018, W0 - 80);
    text(`${w.us.score} : ${w.them.score}`, W0 / 2, 1018, '400 118px "Dela Gothic One", sans-serif', '#fffaff', 'rgba(10,6,16,.6)', 8, W0 - 80);
    // MVP битвы и свой вклад — на тёмной полосе
    const best = w.us.members.map((p) => ({ p, s: p.pts.reduce((t, v) => t + (v || 0), 0) })).filter((q) => q.s > 0).sort((a, b) => b.s - a.s)[0];
    if (best) text(`MVP · ${best.p.nick} · ${best.s} ${plural(best.s, 'очко', 'очка', 'очков')}`, W0 / 2, 1124, '800 30px "M PLUS Rounded 1c", sans-serif', '#ffd36b', 'rgba(10,6,16,.9)', 10);
    const mine = w.us.members.find((p) => p.me);
    const my = mine ? mine.pts.reduce((t, v) => t + (v || 0), 0) : 0;
    text(mine && mine.pts.length ? `${$t('Мой вклад: +{0}', my)} · ${S.me.nick}` : $t('Игрок {0}', S.me.nick), W0 / 2, 1162, '700 24px "M PLUS Rounded 1c", sans-serif', mine && mine.pts.length ? '#7cf0c4' : '#f7d0ff');
    const g = x.createLinearGradient(0, H0 - 96, 0, H0 - 38); g.addColorStop(0, '#fff0fb'); g.addColorStop(0.45, '#f4b8ff'); g.addColorStop(1, '#c98bff');
    x.shadowColor = 'rgba(255,156,232,.7)'; x.shadowBlur = 22;
    x.fillStyle = g; x.beginPath(); x.roundRect(110, H0 - 96, W0 - 220, 58, 29); x.fill(); x.shadowBlur = 0;
    x.lineWidth = 2; x.strokeStyle = '#6a2fa8'; x.stroke();
    text($t('Заходи по ссылке — 10 круток сразу'), W0 / 2, H0 - 58, '800 26px "M PLUS Rounded 1c", sans-serif', '#2a0c4c', 'transparent', 0, W0 - 260);
    return cv.toDataURL('image/jpeg', 0.86);
  }

  // ---------- вкладка «Магазин» (оформление 19.11.2026: разбор «оцени как дизайнер вкладку магазина в гильдии», хозяин игры
  // выбрал все 13 пунктов) ----------
  // Сверху — сундук прошлой недели, если ждёт (золотая плашка «Открыть»), потом витрина, ниже — сундук этой недели.
  // Витрина — нарисованный шкаф гильдии (visuals/guild-shop.webp, Nano Banana Pro в рисовке табло битвы): жетоны — на табличке
  // в короне шкафа, места — четыре ниши 2×2 (места открываются с уровнями гильдии: закрытая ниша — замок и «N ур.»), вещь стоит
  // на подушке, под нишей — табличка с характеристикой («Стиль +4%») и ценой, «куплено ✓» или «N ур.». Нажатие по нише — окно
  // вещи (что даёт, на кого надевается, сколько у тебя, сшивание, «Купить»): жетоны в одно касание больше не тратятся.
  // Под шкафом — когда новые вещи и откуда жетоны (кнопки «Битва» и «Сундук»); правила — в «?».
  const chestImg = (tier) => `<img class="ux-w-cimg" src="/visuals/rewards/chest-${tier >= 5 ? 3 : tier >= 3 ? 2 : 1}.webp" alt="" width="128" height="128" decoding="async">`;
  const SHOP_BG = '/visuals/guild-shop.webp?v=1';
  // значок характеристики у вещи; у туфель (шанс «Ослепительно», «Крит») своего значка нет — только слово
  const STAT_ICN = { charm: 'stat-charm', style: 'stat-style', charisma: 'stat-charisma' };
  const statLine = (k, q) => { const m = ctx.itemMeta?.(k, q); return m ? `${STAT_ICN[m.stat] ? ICN(STAT_ICN[m.stat]) : ''}<span>${m.statName} ${m.pct}</span>` : ''; };
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.8-9.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const placeOf = (i) => S.gwLoot?.shop?.places?.[i];
  // Вторая пачка магазина (19.11.2026, хозяин игры: «4 8 9 10 12»). Шкатулка с вещью (п. 8): случайный вид, качество по шансам
  // (GUILD.shop.box), не больше трёх в неделю; картинки — закрытая и открытая шкатулка из Nano Banana Pro по значку jewelbox
  // (visuals/jewelbox-closed.webp, -open.webp); открытие — та же сцена, что у сундука дня (fx.chestOpen с art)
  const JEWEL_IMG = '<img src="/visuals/jewelbox-closed.webp?v=1" alt="" width="512" height="512" decoding="async">';
  const JEWEL_ART = `<span class="reward-art chest" aria-hidden="true"><img class="reward-closed" src="/visuals/jewelbox-closed.webp?v=1" alt="" width="512" height="512"><img class="reward-open" src="/visuals/jewelbox-open.webp?v=1" alt="" width="512" height="512"></span>`;
  const pctOf = (q) => `+${Math.round((S.roster?.items?.pct?.[q - 1] || 0) * 100)}%`;
  const odds = (b) => b.q.map((p, i) => `<span class="ux-w-bq ux-q${i + 1}">${pctOf(i + 1)} · ${Math.round(p * 100)}%</span>`).join('');
  const sceneIcon = (k, q) => `<img class="ux-w-chi" src="/visuals/items/${k}-${q}.webp?v=2" alt="" width="192" height="192">`;
  function boxHtml(s, tokens) {
    const b = s.box;
    if (!b || !s.open) return '';
    return `<button class="ux-w-box${b.left ? '' : ' off'}" data-a="gwBoxAsk"><span class="ux-w-boxi">${JEWEL_IMG}</span>
      <span class="grow"><b>${$t('Шкатулка с вещью')}</b><small class="ux-w-bodds">${odds(b)}</small><small>${b.left ? $t('осталось на неделе: {0} из {1}', b.left, b.perWeek) : $t('на этой неделе — всё')}</small></span>
      <span class="ux-w-boxp${b.price > tokens ? ' lack' : ''}">${TOKEN}<b>${fmt(b.price)}</b></span></button>`;
  }
  // окно шкатулки: что может выпасть и с какими шансами, сколько осталось на неделе, «Открыть за 250» или почему нельзя
  // Окно шкатулки (оформление 19.11.2026: «и это получше оформим»): как окно вещи — заголовок с плашкой «Случайная вещь»,
  // шкатулка крупно в свечении, рядом ценник и точки «осталось на неделе»; «Может выпасть» — строка на качество: оправа
  // с «+4%», шанс числом и полосой, вещи этого качества своими рисунками (у +4/+7/+10 они разные); +10% — тусклой строкой
  function boxSheet() {
    const v = S.gwLoot, s = v?.shop, b = s?.box, tokens = v?.tokens || 0;
    if (!b) return;
    const kinds = Object.keys(S.roster?.items?.kinds || {}), lack = b.price - tokens, nq = (S.roster?.items?.pct || [0, 0, 0]).length;
    const row = (q) => {
      const p = b.q[q - 1] || 0;
      return `<div class="ux-w-bxr ux-q${q}${p ? '' : ' off'}"><span class="ux-w-bxq" style="background-image:url(/visuals/items/socket-${q}.webp?v=1)"><b>${pctOf(q)}</b></span>
        <div class="ux-w-bxm"><div class="ux-w-bxh">${p ? `<b>${Math.round(p * 100)}%</b><span class="ux-w-bxbar"><i style="transform:scaleX(${p.toFixed(3)})"></i></span>` : `<small>${$t('только сшиванием')}</small>`}</div>
          <div class="ux-w-bxk">${kinds.map((k) => `<span>${IMGQ(k, q)}</span>`).join('')}</div></div></div>`;
    };
    const pips = Array.from({ length: b.perWeek }, (_, k) => `<i class="${k < b.left ? 'on' : ''}"></i>`).join('');
    const act = !s.open ? `<p class="ux-w-istop">${ICN('lock')}<span>${$t('Магазин откроется на {0}-м уровне гильдии.', s.level)}</span></p>`
      : !b.left ? `<p class="ux-w-istop">${ICN('clock')}<span>${$t('Шкатулки этой недели кончились · новые через {0}', fmtLeft(s.endsAt - now()))}</span></p>`
        : tokens < b.price ? `<p class="ux-w-istop">${TOKEN}<span>${$t('Не хватает жетонов: {0}', fmt(b.price - tokens))}</span></p>
          <div class="ux-w-isrc"><button class="btn" data-a="gdTab" data-t="war">${ICN('swords')}<span>${$t('Битва')}</span></button><button class="btn" data-a="gwToChest">${ICN('chest')}<span>${$t('Сундук')}</span></button></div>`
          : `<button class="btn primary block ux-w-ibuy" data-a="gwBox"><span>${$t('Открыть за')}</span>${TOKEN}<b>${fmt(b.price)}</b></button>`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${$t('Шкатулка с вещью')}</h2><span class="qt-hsub">${ICN('jewelbox')}<span><b>${$t('Случайная вещь')}</b><small>${$t('вид — любой, качество — по шансам')}</small></span></span></div>
      <div class="ux-w-bxhero"><span class="ux-w-bxart">${JEWEL_IMG}</span>
        <div class="ux-w-bxside"><span class="ux-w-iprice${s.open && b.left && lack > 0 ? ' lack' : ''}">${TOKEN}<b>${fmt(b.price)}</b></span>
          <span class="ux-w-bxleft"><span class="ux-w-bxpips" aria-hidden="true">${pips}</span><small>${$t('осталось на неделе: {0} из {1}', b.left, b.perWeek)}</small></span></div></div>
      <div class="ux-w-rb"><h4>${$t('Может выпасть')}</h4><div class="ux-w-bxrs">${Array.from({ length: nq }, (_, k) => row(k + 1)).join('')}</div></div>
      ${act}`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-ish', 'ux-w-rsh', 'ux-w-bxs');
  }
  // «новые вещи» (п. 4): неделя — как weekKey на сервере (с понедельника 00:00 МСК); отметка — в браузере игрока
  const weekNo = () => Math.floor((Math.floor((now() + 3 * 3600e3) / 864e5) + 3) / 7);
  const shopSeenKey = () => `uwuGShopSeen:${S.me?.id || 0}`;
  const shopSeen = () => { try { return Number(localStorage.getItem(shopSeenKey())) || 0; } catch { return 0; } };
  const markShop = () => { if (shopSeen() !== weekNo()) try { localStorage.setItem(shopSeenKey(), String(weekNo())); } catch {} };
  const shopNew = () => on() && (S.me?.guild?.level || 0) >= (G()?.shop?.places?.[0] ?? 2) && !S.me?.guild?.chest && shopSeen() !== weekNo();
  function nicheHtml(p, tokens) {
    const tag = !p.open ? `<span class="ux-w-vtag lock">${ICN('lock')}<b>${$t('{0} ур.', p.level)}</b></span>`
      : p.bought ? `<span class="ux-w-vtag got"><b>${$t('куплено')}</b><i>${CHECK}</i></span>`
        : `<span class="ux-w-vtag${p.price > tokens ? ' lack' : ''}"><b>${TOKEN}${fmt(p.price)}</b></span>`;
    // характеристика — плашкой вверху арки, под лампой; у закрытого места вещь и плашки не видно — ниша под тканью с замком
    return `<button class="ux-w-vn n${p.i} ux-q${p.q}${p.open ? '' : ' lock'}${p.bought ? ' got' : ''}" data-a="gwItem" data-i="${p.i}" aria-label="${esc(itemLabel(p.kind, p.q))}">
      <span class="ux-w-vi">${itemIcon(p.kind, p.q)}</span>${p.open ? `<span class="ux-w-vst">${statLine(p.kind, p.q)}</span>` : '<span class="ux-w-vlk" aria-hidden="true"></span>'}${tag}</button>`;
  }
  function shopHtml(s, tokens) {
    return `<div class="panel ux-w-shop"><h3>${$t('Магазин гильдии')}${qBtn('gwShopHow')}</h3>
        <div class="ux-w-vit" style="background-image:url(${SHOP_BG})">
          <div class="ux-w-vwal" role="img" aria-label="${$t('жетонов гильдии: {0}', fmt(tokens))}">${TOKEN}<b>${fmt(tokens)}</b></div>
          ${s.places.map((p) => nicheHtml(p, tokens)).join('')}
        </div>
        ${s.open ? '' : `<p class="ux-w-vnote">${$t('Магазин откроется на {0}-м уровне гильдии.', s.level)}</p>`}
        ${boxHtml(s, tokens)}
        <div class="ux-w-vfoot"><span class="ux-w-vclk">${ICN('clock')}<span>${$t('новые вещи через')} <i data-gw-until="${s.endsAt}">${fmtLeft(s.endsAt - now())}</i></span></span>
          <span class="ux-w-vsrc"><small>${$t('жетоны дают')}</small><button class="ux-w-vch" data-a="gdTab" data-t="war">${ICN('swords')}<span>${$t('Битва')}</span></button><button class="ux-w-vch" data-a="gwToChest">${ICN('chest')}<span>${$t('Сундук')}</span></button></span></div>
      </div>`;
  }
  // Окно вещи (п. 8; оформление 19.11.2026: «также эти вкладки давай оформим красивее»): заголовок — вещь шрифтом названий с
  // розовым штрихом, под ним плашка с характеристикой; вещь — в оправе медальона своего качества (как гнёзда в карточке тянки)
  // с ценником; блоки «Надевается на» (плитки редкостей с гнёздами ромбами, как во «Вещах»), «У тебя» (числа и сшивание
  // «вещь ×3 → получше»); внизу — «Купить за N» и «Подарить соклановцу» или строка, почему нельзя
  const IMGQ = (k, q) => `<img src="/visuals/items/${k}-${q}.webp?v=2" alt="" width="192" height="192" decoding="async">`;
  const RAR_ICN = (r) => `<img src="/visuals/icons/rarity-${r}.webp?v=1" alt="" width="160" height="160" decoding="async">`;
  function itemSheet(p) {
    const v = S.gwLoot, tokens = v?.tokens || 0, m = ctx.itemMeta?.(p.kind, p.q), lack = p.price - tokens;
    const slots = m ? Object.entries(m.slots).map(([r, n]) => `<div class="ux-it-sl" style="--badge:var(--r-${r})"><b>${esc(S.roster.rarity[r]?.label || r)}</b><span>${RAR_ICN(r)}<i aria-label="${$t('гнёзд: {0}', n)}">${'<em></em>'.repeat(n)}</i></span></div>`).join('') : '';
    const sew = m?.next ? `<div class="ux-w-isew2"><span class="ux-it-s3 ux-q${p.q}">${IMGQ(p.kind, p.q)}<b>×${m.sew}</b></span><i aria-hidden="true">→</i><span class="ux-it-s1 ux-q${p.q + 1}">${IMGQ(p.kind, p.q + 1)}</span>
        <small>${$t('свободных: {0} из {1} — {2}', Math.min(m.free, m.sew), m.sew, m.free >= m.sew ? $t('можно сшить во «Вещах»') : $t('сшиваются в одну {0}', m.next))}</small></div>` : '';
    const act = !p.open ? `<p class="ux-w-istop">${ICN('lock')}<span>${$t('Место откроется на {0}-м уровне гильдии', p.level)}</span></p>`
      : p.bought ? `<p class="ux-w-istop ok"><i>${CHECK}</i><span>${$t('Куплено на этой неделе · новые вещи через {0}', fmtLeft((v?.shop?.endsAt || now()) - now()))}</span></p>`
        : lack > 0 ? `<p class="ux-w-istop">${TOKEN}<span>${$t('Не хватает жетонов: {0}', fmt(lack))}</span></p>
          <div class="ux-w-isrc"><button class="btn" data-a="gdTab" data-t="war">${ICN('swords')}<span>${$t('Битва')}</span></button><button class="btn" data-a="gwToChest">${ICN('chest')}<span>${$t('Сундук')}</span></button></div>`
          : `<button class="btn primary block ux-w-ibuy" data-a="gwBuy" data-i="${p.i}"><span>${$t('Купить за')}</span>${TOKEN}<b>${fmt(p.price)}</b></button>
            ${mates().length ? `<button class="btn block ux-w-igift" data-a="gwGiftPick" data-i="${p.i}">${ICN('gift')}<span>${$t('Подарить соклановцу')}</span></button>` : ''}`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <div class="qt-head"><h2>${esc(itemLabel(p.kind, p.q))}</h2><span class="qt-hsub">${m && STAT_ICN[m.stat] ? ICN(STAT_ICN[m.stat]) : ICN('star-gold')}<span><b>${m ? `${m.statFull} ${m.pct}` : ''}</b><small>${$t('тянке, на которую надета')}</small></span></span></div>
      <div class="ux-w-imed ux-q${p.q}"><span class="ux-w-imedi" style="background-image:url(/visuals/items/socket-${p.q}.webp?v=1)">${IMGQ(p.kind, p.q)}</span>
        <span class="ux-w-iprice${p.open && !p.bought && lack > 0 ? ' lack' : ''}">${TOKEN}<b>${fmt(p.price)}</b></span></div>
      ${m ? `<div class="ux-w-rb"><h4>${$t('Надевается на')}</h4><div class="ux-it-slr">${slots}</div><p class="ux-w-rnote ux-w-rnote2">${$t('столько гнёзд у тянки этой редкости')}</p></div>
      <div class="ux-w-rb"><h4>${$t('У тебя')}</h4><div class="ux-w-inums"><span><b>${m.have}</b>${$t('всего')}</span><span><b>${m.free}</b>${$t('свободно')}</span></div>${sew}</div>` : ''}
      ${act}`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-ish', 'ux-w-rsh');
  }
  // Подарок соклановцу (19.11.2026, третья пачка магазина, п. 4): кому — список участников гильдии (кроме себя), потом
  // подтверждение; вещь уходит письмом в почту получателя, место витрины у дарителя — купленным, в чате — строка «дарит»
  const mates = () => (S.guild?.guild?.members || []).filter((m) => m.id !== S.me?.id);
  function giftPick(p) {
    const list = mates().slice().sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0)); // кто недавно заходил — выше
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Кому подарить?')}</h2>
      <div class="ux-w-ihero ux-q${p.q}"><span class="ux-w-ibig">${itemIcon(p.kind, p.q)}</span><div class="grow"><b>${esc(itemLabel(p.kind, p.q))}</b><small>${$t('придёт письмом в почту')}</small></div></div>
      <div class="ux-w-gps">${list.map((m) => `<button class="ux-w-gp" data-a="gwGiftAsk" data-i="${p.i}" data-to="${m.id}"><span class="ava">${playerAva(m)}</span><span class="grow"><b>${esc(m.nick)}</b><small>${$t('ур. {0}', m.level || 1)}</small></span>${ICN('gift')}</button>`).join('')}</div>`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-ish');
  }
  function giftAsk(p, to) {
    const m = mates().find((x) => x.id === to);
    if (!m) return;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${$t('Подарить?')}</h2>
      <div class="ux-w-gto"><span class="ux-w-ibig">${itemIcon(p.kind, p.q)}</span><i aria-hidden="true">→</i><span class="ava">${playerAva(m)}</span></div>
      <p class="ux-w-inote2"><b>${esc(itemLabel(p.kind, p.q))}</b> — ${esc(m.nick)}</p>
      <p class="ux-w-istop">${ICN('mail')}<span>${$t('Придёт письмом в почту, в чат гильдии — строка о подарке. Это место витрины у тебя на этой неделе будет занято.')}</span></p>
      <button class="btn primary block ux-w-ibuy" data-a="gwGift" data-i="${p.i}" data-to="${m.id}"><span>${$t('Подарить за')}</span>${TOKEN}<b>${fmt(p.price)}</b></button>
      <button class="btn block ux-w-later" data-a="gwGiftPick" data-i="${p.i}">${$t('Выбрать другого')}</button>`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-ish');
  }
  // Покупка — сценкой на витрине (п. 8): лампа ниши вспыхивает, вещь поднимается с подушки и летит во вкладку меню
  // («Коллекция» — себе, «Чат» гильдии — подарок); разово, WAAPI; «меньше движения» — без неё. Вспышка и вещь — отдельные
  // слои поверх страницы: витрину тут же перерисовывает loadLoot, класс на нише пропал бы. Класс .ux-w-fly занят полётом
  // очков на табло битвы
  function nicheFly(i, k, q, toEl) {
    const n = document.querySelector(`.ux-w-vn[data-i="${i}"]`), im = n?.querySelector('.ux-w-vi');
    if (!n || !im || calm()) return Promise.resolve(false);
    const nr = n.getBoundingClientRect(), fl = document.createElement('i');
    fl.className = 'ux-w-vflash';
    Object.assign(fl.style, { left: `${nr.left}px`, top: `${nr.top}px`, width: `${nr.width}px`, height: `${nr.height}px` });
    document.body.append(fl);
    fl.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 800, easing: 'ease-out' }).finished.then(() => fl.remove(), () => fl.remove());
    const a = im.getBoundingClientRect(), b = toEl?.getBoundingClientRect();
    const el = document.createElement('img');
    el.src = `/visuals/items/${k}-${q}.webp?v=2`; el.alt = ''; el.className = 'ux-w-ifly';
    Object.assign(el.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    document.body.append(el);
    const dx = b ? b.left + b.width / 2 - (a.left + a.width / 2) : 0, dy = b ? b.top + b.height / 2 - (a.top + a.height / 2) : -160;
    sfx('reward');
    return el.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: 'translate(0, -28px) scale(1.2)', opacity: 1, offset: 0.32 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3)`, opacity: 0.15 },
    ], { duration: 1050, easing: 'cubic-bezier(.45,0,.3,1)' }).finished.then(() => { el.remove(); haptic('soft'); return true; }, () => { el.remove(); return false; });
  }
  // куплено (п. 9): вещь в «Вещах» коллекции, «Надеть на тянку» — сразу к выбору тянки
  const boughtSheet = (b, title = $t('Куплено')) => { openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
      <h2>${title}</h2>
      <div class="ux-w-ihero ux-q${b.q}"><span class="ux-w-ibig">${itemIcon(b.kind, b.q)}</span><div class="grow"><b>${esc(itemLabel(b.kind, b.q))}</b><small>${$t('лежит в «Вещах» коллекции')}</small></div></div>
      ${ctx.itemWear ? `<button class="btn primary block" data-a="gwWear" data-k="${esc(b.kind)}" data-q="${b.q}">${$t('Надеть на тянку')}</button>` : ''}
      <button class="btn block ux-w-later" data-a="closeSheet">${$t('Позже')}</button>`);
    document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-ish');
  };
  // сундук прошлой недели — над витриной (п. 1): ждёт — первым делом
  function readyHtml(c) {
    return c.last && !c.last.claimed
      ? `<div class="ux-w-ready">${chestImg(c.last.tier)}<div class="grow"><b>${$t('Сундук прошлой недели')}</b><small><span>${$t('ступень {0}', c.last.tier)}</span>${tok(c.last.tokens)}${c.last.item ? `<span>${$t('+ вещь')}</span>` : ''}</small></div>
          <button class="btn primary" data-a="gwChest">${$t('Открыть')}</button></div>` : '';
  }
  // Сундук недели (п. 11–13): одна дорожка, как «Победы с наградой» на арене — пять сундуков на равных местах (три вида
  // картинок), заливка доходит до сундука взятой ступени, под сундуком — порог очков и награда (жетоны, шкатулка — вещь);
  // строкой — где гильдия сейчас; ниже — свой вклад полоской (без него сундук не достанется) и как набрать очки
  function chestHtml(c) {
    const n = c.tiers.length, reached = c.tiers.filter((t) => c.pts >= t).length;
    let pos = 1;
    if (reached < n) { const from = reached ? c.tiers[reached - 1] : 0, frac = Math.max(0, Math.min(1, (c.pts - from) / (c.tiers[reached] - from))); pos = reached ? (reached - 0.5 + frac) / n : (frac * 0.5) / n; }
    const stop = (t, i) => `<div class="ux-w-cs${c.pts >= t ? ' on' : ''}${i === reached ? ' next' : ''}"><span class="ux-w-csi">${chestImg(i + 1)}${c.pts >= t ? `<i>${CHECK}</i>` : ''}</span>
        <small>${fmt(t)}</small><span class="ux-w-csr">${tok(c.tokens[i])}${i + 1 >= c.itemFrom ? ICN('jewelbox') : ''}</span></div>`;
    const status = reached >= n ? $t('Взята последняя ступень: {0} жетонов и вещь', fmt(c.tokens[n - 1]))
      : $t('{0} очков гильдии · ещё {1} до следующего сундука', fmt(c.pts), fmt(c.tiers[reached] - c.pts));
    const P = G()?.points || {}, ok = c.mine >= c.need;
    // «как набрать очки» — кнопками (третья пачка, п. 7): арена, лист Испытаний, вкладка «Битва»
    const earn = [['trophy', $t('победа на арене'), P.arenaWin, 'data-a="tab" data-t="arena"'], S.me.abyss?.on ? ['star-gold', $t('Бездна'), P.trialWin, 'data-a="abyssOpen"'] : ['boss-move', $t('Испытание'), P.trialWin, 'data-a="trialsOpen"'],
      ['swords', $t('атака в битве'), P.warAttack, 'data-a="gdTab" data-t="war"']].filter((x) => x[2]);
    return `<div class="panel ux-w-chest"><h3>${$t('Сундук недели')}<span class="ux-w-ctime">${ICN('clock')}<i data-gw-until="${c.endsAt}">${fmtLeft(c.endsAt - now())}</i></span>${qBtn('gwChestHow')}</h3>
        <div class="ux-w-ctrack" style="--n:${n}"><div class="ux-w-cline"><i style="transform:scaleX(${pos.toFixed(3)})"></i></div>${c.tiers.map(stop).join('')}</div>
        <p class="ux-w-cstat${reached >= n ? ' full' : ''}">${status}</p>
        <div class="ux-w-cmine${ok ? ' ok' : ''}"><div class="ux-w-cmh"><b>${$t('Твой вклад')}</b><em>${fmt(c.mine)} / ${fmt(c.need)}</em></div>
          <div class="ux-w-cmbar"><i style="transform:scaleX(${Math.min(1, c.mine / Math.max(1, c.need)).toFixed(3)})"></i></div>
          <small>${ok ? $t('Сундук этой недели будет твоим') : $t('Ещё {0} — и сундук будет твоим: без вклада он не достаётся', fmt(c.need - c.mine))}</small>
          ${earn.length ? `<div class="ux-w-cearn">${earn.map(([ic, t, k, a]) => `<button class="ux-w-cer" ${a}>${ICN(ic)}<span>${t}</span><b>+${k}</b><i aria-hidden="true">›</i></button>`).join('')}</div>` : ''}</div>
        ${(c.top || []).length ? `<div class="ux-w-ctop"><small>${$t('Лучшие на неделе')}</small>${c.top.map((p, i) => `<div class="ux-w-ctp${p.id === S.me?.id ? ' me' : ''}"><img class="ux-w-ctm" src="/visuals/icons/place-${i + 1}.webp?v=1" alt="${i + 1}" width="160" height="160"><span class="ava">${playerAva(p)}</span><b>${esc(p.nick)}</b><em>+${fmt(p.pts)}</em></div>`).join('')}</div>` : ''}
      </div>`;
  }
  function lootHtml() {
    const v = S.gwLoot;
    if (!v) { if (!S.pv) loadLoot(false); return skel('rows'); }
    if (v.err) return `<div class="panel"><p class="muted">${$t('Не получилось загрузить магазин.')}</p><button class="btn block" data-a="gwReload">${$t('Обновить')}</button></div>`;
    return `${readyHtml(v.chest)}${shopHtml(v.shop, v.tokens)}${chestHtml(v.chest)}`;
  }

  // окно с наградой: жетоны, искры, вещь
  function lootSheet(title, sub, list) {
    const tile = (ic, n, t) => `<div class="ux-w-got"><i>${ic}</i><b>${n}</b><small>${t}</small></div>`;
    const tiles = list.map((r) => [
      r.tokens ? tile(TOKEN, `+${fmt(r.tokens)}`, plural(r.tokens, 'жетон', 'жетона', 'жетонов')) : '',
      r.iskry ? tile(ICN('iskry'), `+${fmt(r.iskry)}`, plural(r.iskry, 'искра', 'искры', 'искр')) : '',
      r.item ? tile(itemIcon(r.item.kind, r.item.q), itemLabel(r.item.kind, r.item.q), $t('вещь')) : '',
    ].join('')).join('');
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${title}</h2>
      ${sub ? `<p class="muted">${sub}</p>` : ''}<div class="ux-w-gots">${tiles}</div>
      <button class="btn primary block" data-a="closeSheet">${$t('Забрать')}</button>`);
    sfx('reward');
    haptic('medium');
  }

  let acting = false;
  const act = async (name, body, done) => {
    if (acting) return;
    acting = true;
    try { done(await api(name, body)); } catch {} finally { acting = false; }
  };

  const handlers = {
    gwReload: () => { S.gwV = null; S.gwLoot = null; render(); },
    gwSeg: (d) => { S.gwSeg = d.v === 'us' ? 'us' : 'them'; render(); },
    // Правила битвы (19.11.2026, хозяин игры: «давай здесь получше покрасивее и подоступнее оформим как в испытаниях делали»;
    // до этого — список «про что — фразы»): как лист Испытаний — заголовок шрифтом названий с розовым штрихом и плашкой
    // расписания (идёт — сколько осталось, нет — когда следующая), «Как победить» с проводницей, очки за атаку плитками
    // (выбитая, победа, разгром), правила строками со значками набора, «Как читать список» — образцами из самого списка
    // (номер, точки, лучший удар, разгром, «закрыт», «идёт бой»; у своих — фишка атаки и «отбито»), награда за победу и поражение
    gwRules: () => {
      const c = cfg(), v = S.gwV, w = v?.war;
      const when = w?.active ? $t('идёт сейчас · ещё {0}', fmtLeft(w.endsAt - now())) : v?.next ? $t('длится {0} ч · следующая через {1}', c.hours, fmtLeft(v.next - now())) : $t('длится {0} ч', c.hours);
      const row = (ic, k, t) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${ICN(ic)}</i><span><b>${k}</b>${t}</span></div>`;
      const leg = (sample, t) => `<div class="ux-w-rl"><span class="ux-w-rls" aria-hidden="true">${sample}</span><span>${t}</span></div>`;
      const six = 3 * c.koPoint + c.winPoints;
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="qt-head"><h2>${$t('Битва гильдий')}</h2><span class="qt-hsub">${ICN('calendar')}<span><b>${$t('Вторник и пятница, 12:00 по Москве')}</b><small>${when}</small></span></span></div>
        <div class="qt-how"><img class="qt-how-ava" src="/visuals/icons/guide-avatar.webp?v=1" alt="" width="160" height="160" decoding="async"><span><b>${$t('Как победить')}</b>${$t('Побеждает гильдия, у которой больше очков. Сделай все свои атаки: очки дают и выбитые тянки — даже если бой проигран.')}</span></div>
        <div class="ux-w-rb"><h4>${$t('Очки за атаку')}</h4><div class="ux-w-rpts">
          <div class="ko"><i class="ux-w-gemi" aria-hidden="true"><b></b></i><b>+${c.koPoint}</b><small>${$t('за выбитую тянку')}</small></div>
          <div class="win"><i aria-hidden="true">${ICN('crown-tiara')}</i><b>+${c.winPoints}</b><small>${$t('за победу в бою')}</small></div>
          <div class="wipe"><i aria-hidden="true">${ICN('flame')}</i><b>+${MAXP()}</b><small>${$t('разгром: все пять и победа')}</small></div></div></div>
        <div class="ux-w-rb"><h4>${$t('Правила')}</h4>
          ${row('friends', $t('Кто'), c.activeDays ? $t('Гильдии, где от {0} человек заходили в игру за {1} дн. до начала. В составе — только они.', c.minMembers, c.activeDays)
            : $t('Гильдии от {0} человек. Состав — тот, что был в момент начала.', c.minMembers))}
          ${row('swords', $t('Атаки'), $t('У каждого {0}. Бой как на арене: за соперника ходит ИИ. Атака тратится сразу.', c.attacks))}
          ${row('trophy', $t('Счёт'), $t('Сумма очков всех атак. Если людей в гильдиях разное число — очки на участника.'))}
          ${row('lock', $t('Предел'), $t('Одного соперника бьют не больше {0} раз. При разном числе людей предел свой — он виден в списке.', c.perTarget))}
          ${row('team-ok', $t('Команда'), $t('Атакуешь любым слотом команды — выбор в окне атаки. Защищает основная.'))}
          ${G()?.rejoinSameDays ? row('clock', $t('Выход'), $t('Кто вышел или исключён перед битвой, вернётся в гильдию не раньше чем через {0} дн.', G().rejoinSameDays)) : ''}</div>
        <div class="ux-w-rb ux-w-rleg"><h4>${$t('Как читать список')}</h4>
          <small class="ux-w-rlh">${$t('Соперники')}</small>
          ${leg('<i class="ux-w-rk">1</i>', $t('место по силе'))}
          ${leg(pips(2, c.perTarget), $t('сколько раз наши его били'))}
          ${leg(`<span class="ux-w-tb win"><b>${ICN('crown-tiara')}+${six}</b>${gems(3)}</span>`, $t('лучший удар по нему: корона — победа, камешки — выбитые'))}
          ${leg(`<span class="ux-w-tb win wipe"><b>${ICN('flame')}+${MAXP()}</b>${gems(5)}</span>`, $t('разгром — атака на все очки'))}
          ${leg(`<span class="ux-w-shut">${ICN('lock')}<span>${$t('закрыт')}</span></span>`, $t('атаки по нему кончились'))}
          ${leg(`<span class="ux-w-lv"><i></i><span>${$t('идёт бой')}</span></span>`, $t('его бьют сейчас — можно смотреть'))}
          <small class="ux-w-rlh">${$t('Наши')}</small>
          ${leg(`<b class="ux-w-pt win">${ICN('crown-tiara')}+${six}</b>`, $t('каждая атака: очки, победа, разгром'))}
          ${leg(`<span class="ux-w-dfc">${ICN('guard')}${$t('отбито {0} из {1}', 1, 2)}</span>`, $t('сколько атак соперника отбито'))}</div>
        <div class="ux-w-rb"><h4>${$t('Награда')}</h4><p class="ux-w-rnote">${$t('Тем, кто сделал хотя бы одну атаку.')}</p>
          <div class="ux-w-rwt"><div><b>${$t('Победа')}</b>${rewardLine(c.win)}</div><div><b>${$t('Поражение')}</b>${rewardLine(c.loss)}</div></div></div>`);
      document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh'); // крестик 40 px, как у листа Испытаний
    },
    // «?» сундука недели (оформление 19.11.2026): заголовок с плашкой «открывается в понедельник», очки за дела (плитки с
    // пределом в день), ступени (сундуки с порогом и наградой), кому и когда — строками со значками
    gwChestHow: () => {
      const g = G() || {}, C2 = g.chest || {}, P = g.points || {}, c = S.gwLoot?.chest;
      const tiers = c?.tiers || C2.tiers || [], toks = c?.tokens || C2.tokens || [];
      const row = (ic, k, t) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${ic}</i><span><b>${k}</b>${t}</span></div>`;
      const rich = (C2.rich || []).map((r) => $t('с {0}-го уровня — на {1}% больше', r.level, Math.round((r.k - 1) * 100))).join(', ');
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="qt-head"><h2>${$t('Сундук недели')}</h2><span class="qt-hsub">${ICN('calendar')}<span><b>${$t('Открывается в понедельник')}</b><small>${$t('забрать — всю следующую неделю')}</small></span></span></div>
        <div class="ux-w-rb"><h4>${$t('Очки за дела')}</h4><div class="ux-w-rpts">
          <div class="ko"><i aria-hidden="true">${ICN('trophy')}</i><b>+${P.arenaWin || 0}</b><small>${$t('победа на арене · до {0} в день', P.arenaPerDay || 0)}</small></div>
          <div class="ko"><i aria-hidden="true">${ICN(S.me.abyss?.on ? 'star-gold' : 'boss-move')}</i><b>+${P.trialWin || 0}</b><small>${S.me.abyss?.on ? $t('Бездна · до {0} в день', P.trialPerDay || 0) : $t('Испытание · до {0} в день', P.trialPerDay || 0)}</small></div>
          <div class="win"><i aria-hidden="true">${ICN('swords')}</i><b>+${P.warAttack || 0}</b><small>${$t('атака в битве гильдий')}</small></div></div></div>
        <div class="ux-w-rb"><h4>${$t('Ступени')}</h4><div class="ux-w-rtiers" style="--n:${tiers.length}">${tiers.map((t, i) => `<div><span>${chestImg(i + 1)}</span><small>${fmt(t)}</small><em>${tok(toks[i] || 0)}${i + 1 >= (C2.itemFrom || 99) ? ICN('jewelbox') : ''}</em></div>`).join('')}</div>
          <p class="ux-w-rnote ux-w-rnote2">${$t('Очки копит вся гильдия; под сундуком — порог и награда. С {0}-й ступени — ещё и вещь.', C2.itemFrom || 3)}</p></div>
        <div class="ux-w-rb"><h4>${$t('Кому и когда')}</h4>
          ${row(ICN('guard'), $t('Свой вклад'), $t('Сундук достаётся тем, кто сам принёс за неделю не меньше {0} очков.', C2.minPoints || 0))}
          ${rich ? row(ICN('level'), $t('Уровень гильдии'), $t('Жетонов в сундуке: {0}.', rich)) : ''}
          ${row(ICN('clock'), $t('Когда'), $t('Неделя закрывается в понедельник в 00:00 по Москве. Забрать сундук можно всю следующую неделю.'))}</div>`);
      document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh');
    },
    // окно атаки (п. 1 и 2): команда соперника (разведка), кто из наших уже бил, «до +8», свой слот и тема дня
    gwAsk: (d) => {
      const id = Number(d.id);
      if (!S.gwV?.war?.them.members.some((x) => x.id === id)) return;
      askId = id;
      askOpen();
      if (!S.gwScout?.[id] || S.gwScout[id].err) scout(id);
    },
    gwSlot: (d) => { S.gwSlotSel = Number(d.i); haptic('soft'); askOpen(); },
    // атака тем слотом, что выбран в окне (у старого сервера без слотов — основной командой)
    gwAttack: (d) => {
      const pick = askPick();
      return act('guild/war/attack', { to: Number(d.id), ...(hasSlots() && pick.sel !== null ? { slot: pick.sel } : {}) }, (b) => { closeSheet(); S.gwV = null; S.gwScout = null; openBattle(b, true); });
    },
    // смотреть бой нашего (п. 8): тот же экран, что у просмотра дружеского боя (app.js watchBattle)
    gwWatch: (d) => { if (d.bid) watchBattle?.(d.bid, 'gwar'); },
    gwAll: (d) => { S.gwAll = Number(d.id); render(); },
    // лента «Хода битвы» — раскрыть и свернуть (раскрытие — с въездом ленты один раз)
    gwLog: () => { S.gwLogOpen = !S.gwLogOpen; S.gwLogFresh = S.gwLogOpen; haptic('soft'); render(); },
    // итог картинкой-сторис (п. 12)
    gwShare: async (d, el) => {
      const w = S.gwV?.war;
      if (!w?.result || !showStoryImage) return;
      el?.setAttribute('aria-busy', 'true');
      try {
        const jpg = await drawStory(w);
        const text = w.result === 'win' ? $t('Наша гильдия «{0}» победила «{1}» со счётом {2}:{3} в UWU! Залетай — по ссылке 10 круток сразу', w.us.name, w.them.name, w.us.score, w.them.score)
          : $t('Битва гильдий в UWU: «{0}» — «{1}», {2}:{3}. Залетай — по ссылке 10 круток сразу', w.us.name, w.them.name, w.us.score, w.them.score);
        await showStoryImage(jpg, { title: $t('Поделиться итогом'), text, filename: 'uwu-guild-war.jpg' });
      } finally { el?.removeAttribute('aria-busy'); }
    },
    // «В бой» на табло (п. 3): к списку соперников; те, кого можно бить, вспыхивают
    gwGo: () => {
      if (S.gwSeg === 'us') { S.gwSeg = 'them'; render(); }
      const list = document.querySelector('.ux-w-list');
      if (!list) return;
      list.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
      if (calm()) return;
      list.querySelectorAll('.ux-w-row.tap').forEach((r) => { r.classList.remove('ux-w-flash'); void r.offsetWidth; r.classList.add('ux-w-flash'); });
    },
    // «Напомнить» (п. 4): строка в чат гильдии и бот тем, у кого остались атаки
    gwRemind: () => act('guild/war/remind', {}, (r) => {
      const w = S.gwV?.war;
      if (w?.remind) w.remind.next = r.next;
      render();
      haptic('medium');
      toast($t('Напомнили о битве: {0}', r.reminded));
    }),
    // забрать награду (п. 12): искры летят в кошелёк, жетоны — на вкладку «Магазин» (там их тратят), окно с полученным —
    // когда долетели
    gwClaim: (d, el) => {
      const rect = el?.getBoundingClientRect?.();
      return act('guild/war/claim', {}, (r) => {
        const w = S.gwV?.war;
        if (w?.reward) w.reward.claimed = true; // награда получена — видно сразу, сверка с сервером следом
        S.gwLoot = null; // жетонов стало больше: «Магазин» перечитается, когда его откроют
        const iskry = r.rewards.reduce((s, x) => s + (x.iskry || 0), 0), tokens = r.rewards.reduce((s, x) => s + (x.tokens || 0), 0);
        const fly = !!(rect && flyTo && !calm());
        if (fly) {
          if (iskry) flyTo(rect, document.querySelector('.wallet .chip-iskry'), ICON.spark, 6);
          if (tokens) flyTo(rect, document.querySelector('.tabs [data-t="shop"]'), TOKEN, 5);
        }
        walletBump?.(fly ? 700 : 0);
        render();
        loadWar();
        const one = r.rewards.length === 1 ? r.rewards[0] : null;
        const word = { win: $t('победа'), loss: $t('поражение'), draw: $t('ничья') };
        setTimeout(() => lootSheet($t('Награда за битву'), one ? `${esc(one.vs)} · ${word[one.result] || ''}` : $t('За {0} битвы', r.rewards.length), r.rewards), fly ? 750 : 0);
      });
    },
    // сундук недели (п. 10): открывается сценой, как сундук дня; «меньше движения» или старый app.js — прежним окном
    gwChest: () => act('guild/chest/claim', {}, async (r) => {
      const v = S.gwLoot, c = r.chest, it = c.item;
      if (v?.chest?.last) { v.chest.last.claimed = true; v.tokens += c.tokens; }
      render();
      loadLoot();
      if (calm() || !ctx.chestScene) { lootSheet($t('Сундук недели'), $t('ступень {0}', c.tier), [c]); return; }
      const tk = `+${fmt(c.tokens)} ${plural(c.tokens, 'жетон', 'жетона', 'жетонов')}`;
      await ctx.chestScene({ icon: it ? sceneIcon(it.kind, it.q) : TOKEN, text: it ? `${tk} · ${itemLabel(it.kind, it.q)}` : tk, label: $t('Сундук недели'), cheer: $t('Это от всей гильдии!') });
    }),
    // шкатулка (п. 8): окно → «Открыть за 250» → сцена открытия → «Из шкатулки» с «Надеть на тянку»
    gwBoxAsk: () => boxSheet(),
    gwBox: () => act('guild/shop/box', {}, async (r) => {
      const v = S.gwLoot, b = r.box;
      if (v?.shop?.box) { v.shop.box.left = b.left; v.tokens -= b.price; }
      closeSheet();
      render();
      loadLoot();
      haptic('medium');
      if (!calm() && ctx.chestScene) await ctx.chestScene({ art: JEWEL_ART, icon: sceneIcon(b.kind, b.q), text: itemLabel(b.kind, b.q), label: $t('Шкатулка с вещью'), cheer: b.q > 1 ? $t('Редкая вещь!') : $t('Вещь твоя!') });
      boughtSheet(b, $t('Из шкатулки'));
    }),
    // ниша витрины — окно вещи (п. 8); покупка — только из него
    gwItem: (d) => { const p = placeOf(Number(d.i)); if (p) itemSheet(p); },
    gwBuy: (d) => act('guild/shop/buy', { i: Number(d.i) }, (r) => {
      const v = S.gwLoot, p = v?.shop?.places?.[r.bought.i];
      if (p) { p.bought = true; v.tokens -= r.bought.price; }
      closeSheet();
      render();
      loadLoot();
      sfx('reward');
      haptic('medium');
      // сценка на витрине (третья пачка, п. 8): вещь поднимается с подушки и улетает во вкладку «Коллекция», следом — окно
      // «Куплено» с «Надеть на тянку»
      nicheFly(r.bought.i, r.bought.kind, r.bought.q, document.querySelector('.nav [data-t="collection"]')).then(() => boughtSheet(r.bought));
    }),
    gwGiftPick: (d) => { const p = placeOf(Number(d.i)); if (p) giftPick(p); },
    gwGiftAsk: (d) => { const p = placeOf(Number(d.i)); if (p) giftAsk(p, Number(d.to)); },
    gwGift: (d) => act('guild/shop/gift', { i: Number(d.i), to: Number(d.to) }, (r) => {
      const v = S.gwLoot, g = r.gift, p = v?.shop?.places?.[g.i];
      if (p) { p.bought = true; v.tokens -= g.price; }
      closeSheet();
      render();
      loadLoot();
      haptic('medium');
      nicheFly(g.i, g.kind, g.q, document.querySelector('.tabs [data-t="chat"]') || document.querySelector('.nav [data-t="guild"]'))
        .then(() => toast($t('Подарок отправлен: {0}', esc(g.to.nick))));
    }),
    gwWear: (d) => ctx.itemWear?.(d.k, Number(d.q)),
    // «Сундук» под витриной и в окне вещи: к сундуку недели
    gwToChest: () => { closeSheet(); document.querySelector('.ux-w-chest')?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); },
    // «?» магазина (оформление 19.11.2026: «также эти вкладки давай оформим красивее»): как окно правил битвы — заголовок с
    // плашкой «новые вещи — каждый понедельник», откуда жетоны (плитки), места витрины (оправы с уровнем и ценой; открытые —
    // своего качества, закрытые — пустые с замком), строки правил со значками
    gwShopHow: () => {
      const g = G() || {}, SH = g.shop || {}, sh = S.gwLoot?.shop, lvl = S.gwLoot?.level || S.me?.guild?.level || 1, W2 = g.war || {}, box = SH.box;
      const chestT = S.gwLoot?.chest?.tokens || g.chest?.tokens || []; // жетоны сундука по ступеням — плиткой «от–до», как продажа вещей
      const row = (ic, k, t) => `<div class="ux-w-rr"><i class="ux-w-ric" aria-hidden="true">${ic}</i><span><b>${k}</b>${t}</span></div>`;
      const places = (SH.places || []).map((lv, i) => {
        const q = SH.q?.[i] || 1, open = lvl >= lv;
        return `<div class="ux-w-rpl${open ? ' on' : ''} ux-q${q}"><span class="ux-w-rpli" style="background-image:url(/visuals/items/socket-${open ? q : 0}.webp?v=1)">${open ? `<b>${pctOf(q)}</b>` : ICN('lock')}</span><small>${$t('{0} ур.', lv)}</small><em>${TOKEN}${fmt(SH.price?.[q - 1] || 0)}</em></div>`;
      }).join('');
      openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
        <div class="qt-head"><h2>${$t('Магазин гильдии')}</h2><span class="qt-hsub">${ICN('calendar')}<span><b>${$t('Новые вещи — каждый понедельник')}</b><small>${sh ? $t('следующие через {0}', fmtLeft(sh.endsAt - now())) : $t('в 00:00 по Москве')}</small></span></span></div>
        <div class="ux-w-rb"><h4>${$t('Откуда жетоны')}</h4><div class="ux-w-rpts">
          <div class="win"><i aria-hidden="true">${ICN('swords')}</i><b>+${W2.win?.tokens || 0}</b><small>${$t('за победу в битве · {0} за поражение', W2.loss?.tokens || 0)}</small></div>
          <div class="win"><i aria-hidden="true">${ICN('chest')}</i><b class="rng">${chestT.length ? `${fmt(chestT[0])}–${fmt(chestT[chestT.length - 1])}` : '—'}</b><small>${$t('сундук недели')}</small></div>
          <div class="ko"><i aria-hidden="true">${ICN('jewelbox')}</i><b class="rng">${SH.sell ? `${SH.sell[0]}–${SH.sell[SH.sell.length - 1]}` : '—'}</b><small>${$t('продажа лишних вещей')}</small></div></div></div>
        <div class="ux-w-rb"><h4>${$t('Места на витрине')}</h4><div class="ux-w-rpls">${places}</div>
          <p class="ux-w-rnote ux-w-rnote2">${$t('Открываются с уровнями гильдии. С каждого места — одна покупка в неделю: себе или в подарок.')}</p></div>
        <div class="ux-w-rb"><h4>${$t('Правила')}</h4>
          ${box ? row(ICN('jewelbox'), $t('Шкатулка с вещью'), $t('{0} в неделю за {1}: +4% — {2}%, +7% — {3}%.', box.perWeek, box.price, Math.round(box.q[0] * 100), Math.round((box.q[1] || 0) * 100))) : ''}
          ${row(ICN('gift'), $t('Подарок'), $t('Вещь с витрины можно подарить соклановцу — придёт ему письмом в почту.'))}
          ${row(IMGQ('neck', 3), '+10%', $t('Только сшиванием: три одинаковые свободные вещи — одна получше.'))}
          ${row(TOKEN, $t('Жетоны'), $t('Остаются у тебя и вне гильдии.'))}</div>`);
      document.querySelector('#overlay .sheet')?.classList.add('qt-sh', 'ux-w-rsh');
    },
    // из итога атаки — обратно на вкладку «Битва»
    gwBack: () => { S.gwV = null; S.tab = 'guild'; S.gdTab = 'war'; ctx.leaveBattle(); render(); },
  };

  // числа для меток на вкладках: атак осталось (или «1», если ждёт награда) и ждёт ли сундук
  const warN = () => { const w = S.me?.guild?.war; return !on() || !w ? 0 : w.on ? w.left || 0 : w.claim ? 1 : 0; };
  const shopN = () => (on() && S.me?.guild?.chest ? 1 : 0);

  return { on, warHtml, lootHtml, handlers, warN, shopN, shopNew, markShop,
    // вкладку открыли заново или вернулись из боя — данные перечитываются (и разведка — команды могли смениться)
    reset: () => { S.gwV = null; S.gwLoot = null; S.gwScout = null; lastAt = 0; },
    // Вход на вкладку гильдии «Битва» или «Магазин» — нажатием на вкладку гильдии (guild.js gdTab) или приездом гильдии
    // листанием (guild.js again): уже загруженное остаётся на экране, пока сервер не ответит, — без заготовки на время ответа.
    // Пришло другое — страница перерисуется, то же — нет. Данные другой вкладки не трогаются: сверятся, когда её откроют.
    // Хозяин игры, 11.12.2026, записи с основного: «кгд свайпаешь на магазин вот такая тема на неск секунд», потом —
    // переключения «Битва» ↔ «Магазин», каждое через заготовку («пофиксить прогрузку эту»): reset выбрасывал данные обеих
    again: (t) => {
      S.gwScout = null; lastAt = 0;
      if (t === 'war') { if (S.gwV && !S.gwV.err) loadWar(true); else S.gwV = null; }
      if (t === 'shop') {
        if (S.gwLoot && !S.gwLoot.err) {
          const was = JSON.stringify(S.gwLoot);
          api('guild/loot', {}, { silent: true }).then((r) => { if (!r) return; S.gwLoot = r; if (JSON.stringify(r) !== was) show(onShop, false); }).catch(() => {});
        } else S.gwLoot = null;
      }
    } };
}
