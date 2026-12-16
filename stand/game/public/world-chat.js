import { $t, locale, lang } from '/i18n.js';

// значки меню сообщения и полосы ответа берёт и чат гильдии (guild.js, ответы на сообщения — 28.11.2026)
export { CHAT_ICON, REPLY as IC_REPLY, COPY as IC_COPY, USER as IC_USER, TRASH as IC_TRASH, CLOSE as IC_CLOSE };

// значок общего чата — из набора visuals/icons (Nano Banana Pro, 18.11.2026: «сгень картинку в нано банане для чата»; лист «j» в
// tools/prompts/arena-lobby.md), в рисовке почтового ящика рядом в верхней полосе
const CHAT_ICON = '<img class="chat-ic" src="/visuals/icons/chat.webp?v=2" alt="" width="160" height="160" decoding="async">';

// ---------- Общий чат (20.11.2026, хозяин игры: «давай настроим общий чат сделаем чтоб можно было отвечать на сообщения и в
// целом сделаем дизайн как у обычного телеграм чата но с нашими цветами и стилистикой») ----------
// Окно во весь экран, как чат в Telegram: шапка (назад, значок, «Общий чат», «все игроки · N в сети», правила), лента,
// строка ввода. Чужие сообщения — слева, ава у последнего в серии, ник цветом автора над первым; свои — справа розовые;
// у последнего в серии — хвостик; время — в углу пузыря (у своего ещё часики, пока сервер не принял, и галочка).
// Подряд от одного автора в пределах пяти минут — серия. Между днями — плашка дня; при входе — черта «Новые сообщения»
// перед тем, что пришло без игрока (localStorage uwuWorldSeen:<id>).
// Ответ: нажатие или долгое нажатие по сообщению (правая кнопка мыши) — меню «Ответить / Копировать / Профиль» (у своего —
// «Удалить» вместо «Профиля»: первое нажатие спрашивает, второе удаляет); смахнуть сообщение влево — сразу ответ. Над полем ввода — полоса «Ответ ‹ник›» с началом текста и крестиком; в ответе —
// цитата (ник цветом автора, начало текста), нажатие по ней — лента едет к исходному и подсвечивает его; исходное
// стёрто — «Сообщение удалено». Сервер — game/chat.js (re в ленте, проверка исходного).
// Своё сообщение встаёт в ленту сразу (с часиками), очередь уходит не чаще раза в секунду; отказ — сообщение снимается,
// текст и цитата возвращаются в поле. Лента и черновик живут между открытиями окна (из профиля автора — обратно в чат:
// S.wcReturn в app.js). Движение — разовое (transform / opacity); в .lite и при «меньше движения» его нет.
// Комнаты (20.11.2026, «сделай тут значок ру флага и сша для анг чата»): русская и английская, флаг в шапке — какая открыта,
// нажатие — выбор. Первый раз — по языку игры, дальше — какую выбрал (localStorage uwuWorldRoom). У каждой комнаты своя
// лента (сервер — room в запросах); лента прежней комнаты помнится — переключение назад мгновенное.
const ic = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const SEND = ic('<path fill="currentColor" d="M3.2 20.6l18.3-8.6L3.2 3.4l-.4 6.7 11.4 1.9-11.4 1.9z"/>');
const BACK = ic('<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M15 4.5 7.5 12l7.5 7.5"/>');
const DOWN = ic('<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M6 9.5l6 6 6-6"/>');
const CLOSE = ic('<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>');
const REPLY = ic('<path fill="currentColor" d="M9.6 8.4V4.6L2.8 11l6.8 6.4v-3.8c5.2-.1 8.8 1.4 11.6 5.4-1-5.6-4.3-10.1-11.6-10.6z"/>');
const COPY = ic('<g fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="12" rx="2.5"/><path d="M15.5 5.5v-.3a2 2 0 0 0-2-2H6.4a2 2 0 0 0-2 2v9.1a2 2 0 0 0 2 2h.3"/></g>');
const USER = ic('<path fill="currentColor" d="M12 12.3a4.4 4.4 0 1 0 0-8.8 4.4 4.4 0 0 0 0 8.8zm0 2c-4.4 0-8 2.3-8 5.1V21h16v-1.6c0-2.8-3.6-5.1-8-5.1z"/>');
const CLOCK = ic('<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l2.8 1.9"/></g>');
const CHECK = ic('<path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M4.8 12.6l4.6 4.4L19.2 7"/>');
// Флаги нарисованы: эмодзи-флаги на Windows показываются буквами «RU» и «US». Полосы США — 13, синий угол со звёздами-точками.
const FLAG_RU = '<svg class="ux-wc-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false"><rect width="30" height="20" fill="#fff"/><rect y="6.67" width="30" height="6.67" fill="#1f5bd8"/><rect y="13.33" width="30" height="6.67" fill="#e2262f"/></svg>';
const FLAG_US = `<svg class="ux-wc-flag" viewBox="0 0 30 20" aria-hidden="true" focusable="false"><rect width="30" height="20" fill="#fff"/>${
  Array.from({ length: 7 }, (_, i) => `<rect y="${(i * 2 * 20 / 13).toFixed(2)}" width="30" height="${(20 / 13).toFixed(2)}" fill="#d8232f"/>`).join('')
}<rect width="13" height="${(7 * 20 / 13).toFixed(2)}" fill="#2a3f9a"/>${
  Array.from({ length: 12 }, (_, i) => `<circle cx="${(2 + (i % 4) * 3 + (Math.floor(i / 4) % 2) * 1.5).toFixed(1)}" cy="${(2 + Math.floor(i / 4) * 3.2).toFixed(1)}" r=".7" fill="#fff"/>`).join('')
}</svg>`;
const TRASH = ic('<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7"/><path d="M6.5 6.5l.9 12.2c.1 1 .9 1.8 1.9 1.8h5.4c1 0 1.8-.8 1.9-1.8l.9-12.2M10 10.5v6M14 10.5v6"/></g>');

const GROUP_MS = 5 * 60e3; // подряд от одного автора в пределах пяти минут — одна серия
const RULES_KEY = 'uwuWorldRules'; // правила раскрыты при первом заходе
const SEEN_KEY = 'uwuWorldSeen'; // до какого сообщения игрок дочитал (черта «Новые сообщения»; у английской — :en в конце)
const ROOM_KEY = 'uwuWorldRoom'; // какую комнату игрок выбрал
const DOT_KEY = 'uwuWorldDot'; // до какого сообщения ленту видели в открытом чате — точка на значке (у английской — :en в конце)
const ROOMS = [{ id: 'ru', flag: FLAG_RU, name: () => $t('Русский чат') }, { id: 'en', flag: FLAG_US, name: () => $t('Английский чат') }];
const roomBy = (id) => ROOMS.find((r) => r.id === id) || ROOMS[0];
// лента комнаты — то, что меняется при переключении (остальное у комнат общее: авы, черновик, очередь)
const FEED_KEYS = ['msgs', 'last', 'loaded', 'newId', 'enter', 'below', 'fromBottom', 'seenAt'];
const freshFeed = () => ({ msgs: [], last: 0, loaded: false, newId: 0, enter: true, below: 0, fromBottom: 0, seenAt: 0 });
// цвет ника и цитаты — у каждого игрока свой (по id): розовый и голубой игры и спокойные соседи
const NICK_TINTS = ['#ff8fc4', '#6fe3ff', '#ffd27a', '#7cf0c4', '#c9a6ff', '#ffb37a', '#b5e07a', '#ff9e9e'];
const AVA_COLORS = ['#7a45c6', '#b23f86', '#b07a22', '#2f7f96', '#8f4fd0', '#b5545e']; // ава-буква, пока аву не прислал сервер
const GAP_MS = 1150, QUEUE_MAX = 5, HOT_MS = 20e3, TICK_HOT = 1800, TICK_IDLE = 3500;
const SWIPE_AT = 54, SWIPE_MAX = 74, PRESS_MS = 420, RE_SHOW = 90;

const LESS = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const calm = () => !!LESS?.matches || document.documentElement.classList.contains('lite');
const tint = (uid) => NICK_TINTS[Math.abs(Number(uid) || 0) % NICK_TINTS.length];
const clip = (s, n = RE_SHOW) => { const a = [...String(s || '')]; return a.length > n ? `${a.slice(0, n).join('')}…` : a.join(''); };
const newKey = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function createWorldChat({ S, esc, api, openSheet, playerAva, openPlayer, toast, haptic }) {
  // Лента живёт между открытиями окна: открыл снова — сразу видно прежнее, с сервера приходит только новое.
  // msgs — сообщения сервера по порядку, last — номер самого нового; who — авы авторов (uid → { photo, avatar, avatarAlt });
  // queue — свои, ещё не принятые сервером; reply — на что отвечаем; newId — перед каким сообщением черта «Новые
  // сообщения»; below — сколько чужих пришло, пока лента не у низа; fromBottom — где стояла прокрутка.
  // room — открытая комната, epoch растёт при переключении: ответ, ушедший до него, в ленту не идёт; rooms — ленты
  // остальных комнат (FEED_KEYS)
  const st = { msgs: [], who: new Map(), last: 0, loaded: false, queue: [], draft: '', reply: null, on: 0, newId: 0, enter: false,
    below: 0, fromBottom: 0, hot: 0, glide: 0, sending: false, sentAt: 0, rules: false, busy: false, timer: 0, seenAt: 0, room: '', epoch: 0 };
  const rooms = {};
  let R = null; // разметка открытого окна

  const now = () => Date.now() + (S.offset || 0);
  // время сообщения — серверное; на экране — по часам телефона (как в чате гильдии)
  const local = (t) => new Date(t - (S.offset || 0));
  const dayOf = (t) => local(t).toDateString();
  const timeOf = (t) => local(t).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  function dayName(t) {
    const d = local(t), n = new Date();
    const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400e3);
    return days === 0 ? $t('сегодня') : days === 1 ? $t('вчера') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  }
  const seenKey = () => `${SEEN_KEY}:${S.me?.id || 0}${st.room === 'en' ? ':en' : ''}`;
  function seenGet() { try { const v = localStorage.getItem(seenKey()); return v === null ? null : Number(v) || 0; } catch { return null; } }
  function seenSet(id) {
    if (!id || id <= st.seenAt) return;
    st.seenAt = id;
    try { if (id > (seenGet() || 0)) localStorage.setItem(seenKey(), String(id)); } catch {}
  }

  // ---------- точка на значке ----------
  // Точка на значке общего чата в верхней полосе (13.12.2026, хозяин игры: «давай сделаем красную точку на общем чате когда
  // там новые сообщения но не раздражающую»). Опрос duel/inbox (app.js, раз в 4 с) приносит номер последнего чужого
  // сообщения комнаты игрока — news; точка горит, если оно новее ленты, какой её видели в открытом чате (DOT_KEY пишет
  // dotSeen — пока окно открыто и когда его закрывают). На этом телефоне чат ещё не открывали — отсчёт от черты «Новые
  // сообщения», а без неё — от нынешнего сообщения: старые не в счёт. Без числа и без вечной анимации: появляется мягко один
  // раз (wc-pop), когда сообщение пришло при открытой игре; в обучении и при открытом окне чата точки нет. Ставит её dotSync
  // поверх разметки шапки (render в app.js зовёт её после сборки экрана, как dealBadgeSync). Стили — блок WCDOT13 в skin.css.
  // комната — как в open(): открытая, выбранная раньше или по языку игры
  function pickRoom() {
    if (st.room) return st.room;
    let saved = '';
    try { saved = localStorage.getItem(ROOM_KEY) || ''; } catch {}
    return ROOMS.some((r) => r.id === saved) ? saved : lang() === 'en' ? 'en' : 'ru';
  }
  const keyOf = (base, room) => `${base}:${S.me?.id || 0}${room === 'en' ? ':en' : ''}`;
  function numOf(key) { try { const v = localStorage.getItem(key); return v === null ? null : Number(v) || 0; } catch { return null; } }
  const dot = { on: false, known: false }; // known — опрос уже отвечал: точка, горевшая при запуске, появляется без движения
  function news(id, room) {
    if (!Number.isSafeInteger(id) || id < 0 || room !== pickRoom()) return;
    const key = keyOf(DOT_KEY, room);
    let mark = numOf(key);
    if (mark === null) {
      mark = numOf(keyOf(SEEN_KEY, room)) ?? id;
      try { localStorage.setItem(key, String(mark)); } catch {}
    }
    const pop = id > mark && !dot.on && dot.known;
    dot.on = id > mark;
    dot.known = true;
    dotSync(pop);
  }
  // ленту открытой комнаты видели — до её последнего сообщения точка не нужна
  function dotSeen() {
    dot.on = false;
    if (!st.room || !st.loaded || !st.last) return;
    const key = keyOf(DOT_KEY, st.room);
    try { if (st.last > (numOf(key) ?? -1)) localStorage.setItem(key, String(st.last)); } catch {}
  }
  function dotSync(pop = false) {
    const b = document.querySelector('.top .top-chat');
    if (!b) return;
    const on = dot.on && !R && !(S.me?.tutorial && !S.me.tutorial.done);
    if (b.classList.contains('wc-new') !== on) {
      b.classList.toggle('wc-new', on);
      b.setAttribute('aria-label', on ? $t('Общий чат: есть новые сообщения') : $t('Общий чат'));
    }
    if (!on || !pop || calm()) return;
    b.classList.remove('wc-pop');
    void b.offsetWidth;
    b.classList.add('wc-pop');
    setTimeout(() => b.classList.remove('wc-pop'), 400);
  }

  // ---------- сообщения ----------
  // свои ожидающие — только этой комнаты
  const queued = () => st.queue.filter((q) => q.room === st.room);
  const all = () => { const q = st.queue.length ? queued() : []; return q.length ? [...st.msgs, ...q] : st.msgs; };
  // b начинает новую серию после a: другой автор, другой день, перерыв больше пяти минут или черта «Новые сообщения»
  const split = (a, b) => !a || !b || a.uid !== b.uid || dayOf(a.at) !== dayOf(b.at) || b.at - a.at > GROUP_MS || (!b.tmp && b.id === st.newId);
  function avaInner(uid, nick) {
    const w = st.who.get(uid);
    const pic = w && playerAva ? playerAva({ id: uid, ...w }) : '';
    return pic || `<b class="ux-wc-letter" style="--ac:${AVA_COLORS[Math.abs(Number(uid) || 0) % AVA_COLORS.length]}">${esc([...String(nick || '?')][0] || '?')}</b>`;
  }
  const avaBtn = (m) => `<button type="button" class="ux-wc-ava" data-wc="ava" data-id="${m.uid}" aria-label="${esc(m.nick)}"><span class="ava">${avaInner(m.uid, m.nick)}</span></button>`;
  // Цитата в ответе: ник цветом автора и начало исходного; нажатие — к исходному. Исходного нет — «Сообщение удалено».
  // В своём (розовом) пузыре цитата белая — цвета ников на розовом спорят.
  function quoteHtml(re, mine) {
    if (re.gone) return `<span class="ux-wc-q gone"><b>${$t('Сообщение удалено')}</b></span>`;
    return `<button type="button" class="ux-wc-q" data-wc="quote" data-id="${re.id}"${mine ? '' : ` style="--qc:${tint(re.uid)}"`}><b>${esc(re.nick)}</b><span>${esc(re.raw)}</span></button>`;
  }
  // Время — в нижнем правом углу пузыря: в строке стоит его невидимая копия (держит место в конце последней строки),
  // видимое — поверх, прижато к углу (как в чате гильдии и в Telegram).
  function rowHtml(m, prev, next, pop = false) {
    const mine = m.uid === S.me.id;
    const day = !prev || dayOf(prev.at) !== dayOf(m.at);
    const fresh = !m.tmp && m.id === st.newId;
    const first = split(prev, m), last = split(m, next);
    const p = m.tmp ? ` data-p="${m.key}"` : '';
    const time = esc(timeOf(m.at));
    return (day ? `<div class="ux-wc-day"${p}><span>${esc(dayName(m.at))}</span></div>` : '')
      + (fresh ? `<div class="ux-wc-new" id="wc-new"><span>${$t('Новые сообщения')}</span></div>` : '')
      + `<div class="ux-wc-row ${mine ? 'mine' : 'them'}${first ? ' first' : ''}${last ? ' last' : ''}${m.tmp ? ' ux-wait' : ''}${pop ? ' ux-in' : ''}"${m.tmp ? p : ` data-m="${m.id}"`}>`
      + (mine ? '' : last ? avaBtn(m) : '<i class="ux-wc-gap"></i>')
      + `<div class="ux-wc-bub" tabindex="0">${!mine && first ? `<b class="ux-wc-nick" style="--nc:${tint(m.uid)}">${esc(m.nick)}</b>` : ''}`
      + `${m.re ? quoteHtml(m.re, mine) : ''}<span class="ux-wc-txt">${esc(m.raw)}</span>`
      + `<span class="ux-wc-sp" aria-hidden="true">${time}${mine ? '<i></i>' : ''}</span>`
      + `<small class="ux-wc-tm">${time}${mine ? `<i class="ux-wc-ok">${m.tmp ? CLOCK : CHECK}</i>` : ''}</small></div></div>`;
  }
  const emptyHtml = () => `<div class="ux-wc-empty"><img src="/visuals/empty/friends.webp" alt="" width="512" height="512" loading="lazy" decoding="async">
    <b>${$t('В чате пока тихо')}</b><p>${$t('Напиши первым — сообщение увидят все игроки')}</p></div>`;
  function listHtml() {
    if (!st.loaded) return `<div class="ux-wc-svc">${$t('Загружаем сообщения…')}</div>`;
    const a = all();
    if (!a.length) return emptyHtml();
    const keep = S.roster?.guild?.chat?.keep || 200;
    return `<div class="ux-wc-svc">${$t('Сообщения видят все игроки · хранятся последние {0}', keep)}</div>${a.map((m, i) => rowHtml(m, a[i - 1], a[i + 1])).join('')}`;
  }
  const rowOf = (m) => R?.list.querySelector(m.tmp ? `.ux-wc-row[data-p="${m.key}"]` : `.ux-wc-row[data-m="${m.id}"]`);
  const msgOfRow = (row) => (row?.dataset.m ? st.msgs.find((m) => m.id === Number(row.dataset.m)) || null : null);

  // ---------- шапка, правила, полоса ответа ----------
  const subText = () => `${roomBy(st.room).name()}${st.on ? ` · ${$t('{0} в сети', st.on)}` : ''}`;
  const roomBtnHtml = () => `${roomBy(st.room).flag}`;
  // Правила: пишем только то, что сервер правда делает (game/chat.js: одна строка до max знаков, сообщение в секунду, грубые
  // слова — звёздочками, хранятся последние keep), о чём просим сами, и что делать с сообщением (ответить, удалить своё).
  function rulesHtml() {
    const items = [
      $t('Общайся вежливо: без оскорблений, угроз и травли'),
      $t('Без спама, флуда и рекламы — не чаще сообщения в секунду'),
      $t('Не делись личными данными — ни своими, ни чужими'),
      $t('Не продавай и не покупай аккаунты, искры и осколки'),
      $t('Грубые слова скрываются звёздочками'),
    ];
    return `<div class="ux-wc-rules" id="wc-rules"${st.rules ? '' : ' hidden'}><div class="ux-wc-rules-h"><img src="/visuals/icons/scroll.webp?v=1" alt="" width="160" height="160"><b>${$t('Правила чата')}</b></div>
      <ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>
      <p class="ux-wc-tip"><i>${REPLY}</i><span>${$t('Нажми на сообщение — ответить, скопировать или удалить своё; смахни влево — сразу ответ')}</span></p>
      <button type="button" class="btn primary ux-wc-rok" data-wc="rulesOk">${$t('Понятно')}</button></div>`;
  }
  function rbarHtml() {
    const r = st.reply;
    if (!r) return '';
    return `<i class="ux-wc-rbar-ic">${REPLY}</i><button type="button" class="ux-wc-rbar-q" data-wc="rgo" style="--qc:${tint(r.uid)}"><b>${$t('Ответ {0}', `<span>${esc(r.nick)}</span>`)}</b><small>${esc(r.raw)}</small></button>`
      + `<button type="button" class="ux-wc-rbar-x" data-wc="rx" aria-label="${$t('Отменить ответ')}">${CLOSE}</button>`;
  }
  function roomHtml() {
    const max = S.roster?.guild?.chat?.max || 300;
    return `<section class="world-room ux-wc" role="dialog" aria-modal="true" aria-labelledby="world-title">
      <header class="ux-wc-head"><button type="button" class="ux-wc-back" data-a="closeSheet" aria-label="${$t('Назад')}">${BACK}</button>
        <span class="ux-wc-hava" aria-hidden="true">${CHAT_ICON}</span>
        <div class="ux-wc-ht"><h2 id="world-title">${$t('Общий чат')}</h2><small class="ux-wc-sub">${subText()}</small></div>
        <button type="button" class="ux-wc-room" data-wc="room" aria-haspopup="menu" aria-label="${$t('Язык чата: {0}', roomBy(st.room).name())}">${roomBtnHtml()}</button>
        <button type="button" class="ux-wc-rbtn${st.rules ? ' on' : ''}" data-wc="rules" aria-expanded="${st.rules}" aria-controls="wc-rules" aria-label="${$t('Правила чата')}"><img src="/visuals/icons/scroll.webp?v=1" alt="" width="160" height="160"></button></header>
      <div class="ux-wc-body"><div class="ux-wc-list" role="log" aria-live="polite">${listHtml()}</div>
        ${rulesHtml()}
        <button type="button" class="ux-wc-down" data-wc="down" aria-label="${$t('К новым сообщениям')}" hidden>${DOWN}<b></b></button>
        <i class="ux-wc-swi" aria-hidden="true" hidden>${REPLY}</i>
        <div class="ux-wc-catch" data-wc="menuX" hidden></div><div class="ux-wc-menu" role="menu" hidden></div></div>
      <p class="ux-wc-status" role="status" hidden></p>
      <div class="ux-wc-rbar"${st.reply ? '' : ' hidden'}>${rbarHtml()}</div>
      <form class="ux-wc-say"><div class="ux-wc-field"><textarea rows="1" maxlength="${max}" autocomplete="off" enterkeyhint="send" placeholder="${$t('Сообщение')}" aria-label="${$t('Сообщение')}"></textarea></div>
        <em class="ux-wc-left" hidden></em><button class="ux-wc-send ux-off" type="submit" aria-label="${$t('Отправить')}">${SEND}</button></form></section>`;
  }

  // ---------- прокрутка ----------
  const nearBottom = (L) => L.scrollHeight - L.scrollTop - L.clientHeight < 60;
  const pinned = (L) => st.glide > performance.now() || nearBottom(L);
  const toBottom = (L) => { L.scrollTop = L.scrollHeight; };
  // к последнему сообщению — плавно, если оно близко; далеко, в лёгком режиме и при «меньше движения» — сразу
  function glide(L) {
    const top = L.scrollHeight - L.clientHeight, d = top - L.scrollTop;
    if (d > 2 && d < L.clientHeight * 1.5 && !calm()) { st.glide = performance.now() + 500; L.scrollTo({ top, behavior: 'smooth' }); }
    else { st.glide = 0; L.scrollTop = top; }
    st.fromBottom = 0;
  }
  // «вниз» — когда лента ушла вверх больше чем на пару сообщений или пришло новое, пока она не у низа (число — сколько)
  function showDown() {
    const b = R?.down;
    if (!b) return;
    const show = st.fromBottom > 160 || st.below > 0;
    const n = st.below > 99 ? '99+' : st.below ? String(st.below) : '';
    if (b.hidden === !show && b.lastElementChild.textContent === n) return;
    b.hidden = !show;
    b.lastElementChild.textContent = n;
  }
  function onScroll() {
    const L = R.list;
    st.fromBottom = L.scrollHeight - L.scrollTop - L.clientHeight;
    if (st.glide && st.fromBottom < 2) st.glide = 0;
    if (st.fromBottom < 60) { st.below = 0; seenSet(st.last); }
    showDown();
    // листают ленту пальцем — меню закрывается (сама лента, пока меню открыто, не едет: apply и openMenu)
    if (menuFor && performance.now() - menuAt > 250) closeMenu();
  }

  // ---------- ответ сервера → лента ----------
  // Ответ опроса или отправки (sent — своё сообщение из очереди). 'gap' — у клиента не то же, что на сервере (стёрли
  // посередине): перечитать целиком.
  function apply(r, sent = null) {
    if (!r || !Array.isArray(r.msgs)) return null;
    for (const [id, w] of Object.entries(r.who || {})) st.who.set(Number(id), w);
    if (typeof r.on === 'number' && r.on !== st.on) { st.on = r.on; if (R) R.sub.textContent = subText(); }
    const L = R?.list || null;
    // открыто меню сообщения — лента не едет к новому (иначе меню закрывалось бы от каждого пришедшего): о новом — «вниз»
    const stick = !L || (pinned(L) && !menuFor);
    let full = !st.loaded;
    // старые ушли из ленты на сервере (хранятся последние keep) — их нет и здесь
    const was = st.msgs.length;
    st.msgs = r.first === null || r.first === undefined ? [] : st.msgs.filter((m) => m.id >= r.first);
    if (st.msgs.length !== was) full = true;
    // Удалённые авторами (gone — номера с сервера): из данных — сразу, на экране сначала гаснут (fadeDrop); не видно или
    // «меньше движения» — лента собирается заново сразу. У ответов на них цитата становится «Сообщение удалено».
    let fading = null;
    if (Array.isArray(r.gone) && r.gone.length) {
      const gone = new Set(r.gone), n0 = st.msgs.length;
      st.msgs = st.msgs.filter((m) => !gone.has(m.id));
      let quotes = false;
      for (const m of st.msgs) if (m.re && !m.re.gone && gone.has(m.re.id)) { m.re = { id: m.re.id, gone: true }; quotes = true; }
      if (st.msgs.length !== n0 || quotes) {
        fading = L && !calm() ? [...gone].map((id) => L.querySelector(`.ux-wc-row[data-m="${id}"]`)).filter(Boolean) : [];
        if (!fading.length) { fading = null; full = true; }
      }
    }
    const fresh = r.msgs.filter((m) => m.id > st.last);
    st.msgs.push(...fresh);
    if (st.msgs.length) st.last = Math.max(st.last, st.msgs[st.msgs.length - 1].id);
    if (typeof r.count === 'number' && st.msgs.length !== r.count) return 'gap';
    st.loaded = true;
    // исходное, на которое отвечаем, стёрли — полоса ответа уходит (иначе сервер откажет)
    if (st.reply && !st.msgs.some((m) => m.id === st.reply.id)) { st.reply = null; rbarSync(); }
    // Свои из очереди, которые сервер уже принял: пришёл ответ на отправку (sid — номер от сервера) или сообщение
    // вернулось опросом раньше ответа (первое в очереди, тот же текст).
    const done = st.queue.filter((q, i) => (q.sid ? st.msgs.some((m) => m.id === q.sid) : i === 0 && fresh.some((m) => m.uid === S.me.id && m.raw === q.raw)));
    if (done.length) st.queue = st.queue.filter((q) => !done.includes(q));
    if (st.queue.length && fresh.length) full = true; // новое встаёт выше своих ожидающих
    if (fresh.some((m) => m.uid !== S.me.id)) st.hot = performance.now() + HOT_MS; // идёт разговор — опрос чаще
    const entered = st.enter;
    if (entered) { st.enter = false; markNew(); full = true; }
    if (!L) return null;
    if (full) {
      const top = L.scrollTop;
      paint();
      if (entered) place();
      else if (stick || sent) toBottom(L);
      else L.scrollTop = top;
    } else if (fresh.length || done.length) {
      // своё сообщение принято, и другого нового нет — пузырь остаётся на месте и становится обычным (часики → галочка)
      const row = done.length === 1 ? L.querySelector(`.ux-wc-row[data-p="${done[0].key}"]`) : null;
      const own = row && fresh.length === 1 && fresh[0].uid === S.me.id ? fresh[0] : null;
      if (own) settleRow(row, done[0], own);
      else {
        for (const q of done) L.querySelectorAll(`[data-p="${q.key}"]`).forEach((n) => n.remove());
        if (fresh.length) appendRows(fresh, true);
      }
      if (stick || sent) glide(L);
      else {
        const theirs = fresh.filter((m) => m.uid !== S.me.id).length;
        if (theirs) st.below += theirs;
      }
    }
    if (fading && !full) fadeDrop(fading);
    if (!st.glide) st.fromBottom = L.scrollHeight - L.scrollTop - L.clientHeight;
    if (st.fromBottom < 60) { st.below = 0; seenSet(st.last); }
    showDown();
    return null;
  }
  // Удалённые гаснут (ux-out), потом лента собирается заново уже без них: у соседей встают на место ава, хвостик, ник и
  // плашка дня, у ответов — «Сообщение удалено». Что было выше видимой части, сдвигает прокрутку на свою высоту — лента под
  // пальцем стоит. Пересобрали раньше (опрос, отправка) — делать нечего.
  function fadeDrop(nodes) {
    nodes.forEach((n) => n.classList.add('ux-out'));
    const mine = R;
    setTimeout(() => {
      if (R !== mine || !nodes.some((n) => n.isConnected)) return;
      const L = R.list, stick = pinned(L), top = L.scrollTop, box = L.getBoundingClientRect().top;
      const above = nodes.reduce((s, n) => s + (n.isConnected && n.getBoundingClientRect().bottom <= box ? n.offsetHeight : 0), 0);
      paint();
      if (stick) toBottom(L); else L.scrollTop = Math.max(0, top - above);
      st.fromBottom = L.scrollHeight - L.scrollTop - L.clientHeight;
      showDown();
    }, 170);
  }
  // черта «Новые сообщения» — перед первым чужим, пришедшим после прошлого визита (в первый визит черты нет)
  function markNew() {
    const seen = seenGet();
    const m = seen === null ? null : st.msgs.find((x) => x.id > seen && x.uid !== S.me.id);
    st.newId = m ? m.id : 0;
  }
  // куда встать при входе: к черте «Новые сообщения», туда, где читал (вернулся из профиля), или вниз
  function place() {
    const L = R.list, line = L.querySelector('#wc-new');
    if (line) L.scrollTop = Math.max(0, line.offsetTop - 12);
    else if (st.fromBottom > 60) L.scrollTop = Math.max(0, L.scrollHeight - L.clientHeight - st.fromBottom);
    else toBottom(L);
    st.fromBottom = L.scrollHeight - L.scrollTop - L.clientHeight;
  }
  let swipeAnim = null;
  function paint() {
    if (!R) return;
    swipeAnim?.cancel(); // элемент с бегущей анимацией не удаляем
    swipeAnim = null;
    closeMenu();
    R.list.innerHTML = listHtml();
  }
  // Новые — в конец ленты. У прежнего последнего серия могла продолжиться: хвостик и ава переходят к новому.
  function appendRows(items, pop) {
    const L = R.list;
    if (!L.querySelector('.ux-wc-row')) { paint(); return; } // был пустой чат — лента целиком
    const a = all(), k0 = a.indexOf(items[0]);
    if (k0 > 0) edge(a[k0 - 1], a[k0]);
    L.insertAdjacentHTML('beforeend', items.map((m) => { const k = a.indexOf(m); return rowHtml(m, a[k - 1], a[k + 1], pop && !calm()); }).join(''));
  }
  function edge(m, next) {
    const row = rowOf(m);
    if (!row) return;
    const last = split(m, next);
    if (row.classList.contains('last') === last) return;
    row.classList.toggle('last', last);
    if (m.uid === S.me.id) return;
    const side = row.firstElementChild;
    if (last && side?.classList.contains('ux-wc-gap')) side.outerHTML = avaBtn(m);
    else if (!last && side?.classList.contains('ux-wc-ava')) side.outerHTML = '<i class="ux-wc-gap"></i>';
  }
  // пузырь ожидания становится обычным: номер, время и текст — как принял сервер (грубое слово могло стать звёздочками)
  function settleRow(row, item, m) {
    R.list.querySelectorAll(`.ux-wc-day[data-p="${item.key}"]`).forEach((n) => n.removeAttribute('data-p'));
    const a = all(), k = a.indexOf(m);
    const tpl = document.createElement('template');
    tpl.innerHTML = rowHtml(m, a[k - 1], a[k + 1]);
    const nrow = tpl.content.querySelector('.ux-wc-row');
    row.classList.remove('ux-wait');
    row.removeAttribute('data-p');
    row.dataset.m = m.id;
    row.querySelector('.ux-wc-bub').innerHTML = nrow.querySelector('.ux-wc-bub').innerHTML;
  }

  // ---------- опрос и отправка ----------
  // ответы приходят на комнату запроса: переключили комнату, пока ждали (epoch), — ответ в ленту не идёт
  async function reload() {
    const ep = st.epoch;
    st.msgs = [];
    st.last = 0;
    st.loaded = false;
    const r = await api('world/chat', { room: st.room }, { silent: true });
    if (ep === st.epoch) apply(r);
  }
  async function poll() {
    if (st.busy) return;
    st.busy = true;
    try {
      const ep = st.epoch;
      const r = await api('world/chat', st.loaded ? { room: st.room, since: st.last } : { room: st.room }, { silent: true });
      if (ep === st.epoch && apply(r) === 'gap') await reload();
      if (R) dotSeen();
      if (R?.status.dataset.err) { delete R.status.dataset.err; notice(''); }
    } catch {
      if (R) {
        R.status.dataset.err = '1';
        notice($t('Не удалось загрузить сообщения'));
        if (!st.loaded) R.list.innerHTML = '';
      }
    } finally { st.busy = false; }
  }
  function schedule() {
    clearTimeout(st.timer);
    if (!R) return;
    st.timer = setTimeout(async () => {
      if (!R) return;
      if (!document.hidden) await poll();
      schedule();
    }, st.hot > performance.now() ? TICK_HOT : TICK_IDLE);
  }
  function notice(text) {
    if (!R) return;
    R.status.textContent = text;
    R.status.hidden = !text;
  }
  // Своё сообщение — в ленту сразу (с часиками) и в очередь на отправку; с цитатой, если отвечаем
  function enqueue(text) {
    if (st.queue.length >= QUEUE_MAX) { notice($t('Подожди: сообщения ещё отправляются')); return false; }
    const r = st.reply;
    const item = { tmp: true, key: newKey(), room: st.room, uid: S.me.id, nick: S.me.nick, at: now(), raw: text, ...(r ? { re: { id: r.id, uid: r.uid, nick: r.nick, raw: r.raw } } : {}) };
    st.queue.push(item);
    st.hot = performance.now() + HOT_MS;
    haptic?.('soft');
    notice('');
    if (R && st.loaded) {
      appendRows([item], true);
      glide(R.list);
      if (st.below) { st.below = 0; showDown(); }
    }
    pump();
    return true;
  }
  // Очередь уходит по одному, не чаще, чем принимает сервер. Отказ: это сообщение и всё, что ждало за ним, снимается;
  // текст — обратно в поле, цитата — обратно, если исходное ещё в ленте.
  async function pump() {
    if (st.sending || !st.queue.length) return;
    st.sending = true;
    const item = st.queue[0];
    try {
      const wait = st.sentAt + GAP_MS - performance.now();
      if (wait > 0) await new Promise((res) => setTimeout(res, wait));
      if (st.queue[0] === item) { // иначе оно уже пришло опросом — берём следующее
        const ep = st.epoch, here = item.room === st.room;
        const r = await api('world/say', { key: item.key, room: item.room, text: item.raw, ...(item.re ? { re: item.re.id } : {}), ...(here ? { since: st.loaded ? st.last : 0 } : {}) }, { silent: true });
        st.sentAt = performance.now();
        item.sid = r?.id || 0;
        if (here && ep === st.epoch) { if (apply(r, item) === 'gap') await reload(); }
        else {
          // ушло в комнату, которая сейчас не открыта (или её переключали, пока ждали): сообщение на сервере — из очереди
          // долой; в своей комнате оно придёт опросом
          const k = st.queue.indexOf(item);
          if (k >= 0) st.queue.splice(k, 1);
          R?.list.querySelectorAll(`[data-p="${item.key}"]`).forEach((n) => n.remove());
        }
      }
    } catch (err) {
      // сервер сообщение принял, сорвалось только перечитывание ленты — оно придёт следующим опросом (текст в поле не
      // возвращаем: ушёл бы второй раз)
      if (item.sid) {
        const k = st.queue.indexOf(item);
        if (k >= 0) st.queue.splice(k, 1);
        R?.list.querySelectorAll(`[data-p="${item.key}"]`).forEach((n) => n.remove());
      } else {
        const at = st.queue.indexOf(item);
        const lost = at < 0 ? [] : st.queue.splice(at);
        if (R && st.loaded && lost.length) {
          for (const x of lost) R.list.querySelectorAll(`[data-p="${x.key}"]`).forEach((n) => n.remove());
          const a = all();
          if (a.length) edge(a[a.length - 1], null); else paint();
        }
        const text = lost.map((x) => x.raw).join(' ');
        if (text) st.draft = st.draft.trim() ? `${text} ${st.draft}` : text;
        const re = lost[0]?.re;
        if (re && !st.reply && st.msgs.some((m) => m.id === re.id)) st.reply = re;
        if (R) { R.input.value = st.draft; fit(); sync(); rbarSync(); }
        if (lost.length) notice(err?.message || $t('Не удалось отправить'));
      }
    } finally { st.sending = false; }
    if (st.queue.length) pump();
  }

  // ---------- поле ввода ----------
  // textarea растёт до пяти строк; Enter отправляет (сообщение — одна строка: переносов сервер не хранит)
  function fit() {
    const i = R?.input;
    if (!i) return;
    const len = i.value.length;
    if (len < (i._len || 0) && i.style.height) i.style.height = '';
    i._len = len;
    const h = Math.min(124, i.scrollHeight);
    if (h > i.offsetHeight + 1) i.style.height = `${h}px`;
  }
  function sync() {
    if (!R) return;
    const v = R.input.value;
    R.send.classList.toggle('ux-off', !v.trim());
    const left = (Number(R.input.maxLength) || 300) - [...v].length;
    R.left.hidden = left > 30;
    R.left.textContent = String(left);
  }
  function submit() {
    const text = R.input.value.replace(/\s+/g, ' ').trim();
    if (!text) { R.input.value = ''; st.draft = ''; fit(); sync(); return; }
    if (!enqueue(text)) return;
    R.input.value = '';
    st.draft = '';
    st.reply = null;
    rbarSync();
    fit();
    sync();
  }
  function rbarSync(pop = false) {
    if (!R) return;
    const html = rbarHtml();
    R.rbar.innerHTML = html;
    R.rbar.hidden = !html;
    R.rbar.classList.remove('ux-in');
    if (pop && html && !calm()) { void R.rbar.offsetWidth; R.rbar.classList.add('ux-in'); }
  }
  function startReply(m) {
    if (!m || m.tmp || !R) return;
    closeMenu();
    st.reply = { id: m.id, uid: m.uid, nick: m.nick, raw: clip(m.raw) };
    rbarSync(true);
    R.input.focus({ preventScroll: true });
  }

  // ---------- меню сообщения ----------
  let menuFor = null, menuAt = 0, menuRoom = false; // menuRoom — открыт выбор комнаты (то же окошко меню)
  function openMenu(row, byKey = false) {
    const m = msgOfRow(row);
    if (!m || !R) return;
    closeMenu();
    // лента как раз плавно ехала к новому сообщению — встаёт: меню открывается у пузыря, который под пальцем
    if (st.glide > performance.now()) { st.glide = 0; R.list.scrollTo({ top: R.list.scrollTop, behavior: 'instant' }); }
    menuFor = m;
    menuAt = performance.now();
    row.classList.add('ux-wc-sel');
    const mine = m.uid === S.me.id;
    // своё — ещё «Удалить» (красным; первое нажатие спрашивает «Точно удалить?», второе удаляет), чужое — «Профиль»
    R.menu.innerHTML = `<button type="button" role="menuitem" data-wc="mReply">${REPLY}<span>${$t('Ответить')}</span></button>`
      + `<button type="button" role="menuitem" data-wc="mCopy">${COPY}<span>${$t('Копировать')}</span></button>`
      + (mine ? `<button type="button" role="menuitem" class="danger" data-wc="mDel">${TRASH}<span>${$t('Удалить')}</span></button>`
        : `<button type="button" role="menuitem" data-wc="mProfile">${USER}<span>${$t('Профиль')}</span></button>`);
    R.menu.hidden = false;
    R.catch.hidden = false;
    placeMenu(row);
    R.menu.classList.remove('ux-in');
    if (!calm()) { void R.menu.offsetWidth; R.menu.classList.add('ux-in'); }
    if (byKey) R.menu.querySelector('button')?.focus({ preventScroll: true });
  }
  // под пузырём, а не влезает — над ним; у своих — по правому краю пузыря, у чужих — по левому (и заново, когда меню
  // выросло: «Точно удалить?» — в две строки)
  function placeMenu(row) {
    const mine = row.classList.contains('mine');
    const body = R.body.getBoundingClientRect(), b = row.querySelector('.ux-wc-bub').getBoundingClientRect();
    const mw = R.menu.offsetWidth, mh = R.menu.offsetHeight, pad = 8;
    let top = b.bottom - body.top + 6, below = true;
    if (top + mh > body.height - pad) { top = b.top - body.top - mh - 6; below = false; }
    top = Math.max(pad, Math.min(body.height - mh - pad, top));
    const left = Math.max(pad, Math.min(body.width - mw - pad, mine ? b.right - body.left - mw : b.left - body.left));
    R.menu.style.top = `${Math.round(top)}px`;
    R.menu.style.left = `${Math.round(left)}px`;
    R.menu.style.setProperty('--mo', `${mine ? '100%' : '0'} ${below ? '0' : '100%'}`);
  }
  // Удалить своё: сообщение гаснет сразу, сервер его стирает (game/chat.js worldUnsay), лента собирается без него; у
  // остальных оно гаснет со следующим опросом (gone). Отказ — сообщение возвращается, причина — строкой над полем.
  async function removeMsg(m) {
    closeMenu();
    const row = rowOf(m);
    row?.classList.add('ux-out');
    haptic?.('soft');
    try {
      const ep = st.epoch;
      const r = await api('world/unsay', { id: m.id, room: st.room, since: st.loaded ? st.last : 0 }, { silent: true });
      if (ep === st.epoch && apply(r) === 'gap') await reload();
    } catch (err) {
      if (row?.isConnected) row.classList.remove('ux-out');
      notice(err?.message || $t('Не удалось удалить'));
    }
  }
  function closeMenu() {
    if (!menuFor && !menuRoom) return false;
    menuFor = null;
    menuRoom = false;
    if (R) {
      R.roomBtn.classList.remove('on');
      R.roomBtn.setAttribute('aria-expanded', 'false');
      R.list.querySelector('.ux-wc-sel')?.classList.remove('ux-wc-sel');
      R.menu.hidden = true;
      R.catch.hidden = true;
    }
    return true;
  }
  // ---------- комнаты ----------
  // Выбор комнаты — то же окошко, что меню сообщения, у правого края под флагом: флаг, название, у открытой — галочка
  function openRoomMenu() {
    if (!R) return;
    if (menuRoom) { closeMenu(); return; }
    closeMenu();
    menuRoom = true;
    menuAt = performance.now();
    R.roomBtn.classList.add('on');
    R.roomBtn.setAttribute('aria-expanded', 'true');
    R.menu.innerHTML = ROOMS.map((r) => `<button type="button" role="menuitemradio" aria-checked="${r.id === st.room}" class="ux-wc-ro${r.id === st.room ? ' on' : ''}" data-wc="roomSet" data-r="${r.id}">`
      + `${r.flag}<span>${r.name()}</span>${r.id === st.room ? `<i class="ux-wc-tick">${CHECK}</i>` : ''}</button>`).join('');
    R.menu.hidden = false;
    R.catch.hidden = false;
    const body = R.body.getBoundingClientRect(), fb = R.roomBtn.getBoundingClientRect(), mw = R.menu.offsetWidth;
    R.menu.style.top = '8px';
    R.menu.style.left = `${Math.round(Math.max(8, Math.min(body.width - mw - 8, fb.right - body.left - mw)))}px`;
    R.menu.style.setProperty('--mo', '100% 0');
    R.menu.classList.remove('ux-in');
    if (!calm()) { void R.menu.offsetWidth; R.menu.classList.add('ux-in'); }
  }
  // Другая комната: лента этой — в запас (rooms), лента той — из запаса или с сервера заново; цитата ответа не переезжает
  // (ответ — только внутри комнаты); черновик и свои ожидающие остаются (ожидающее уйдёт в свою комнату).
  function switchRoom(next) {
    if (!ROOMS.some((r) => r.id === next)) return;
    try { localStorage.setItem(ROOM_KEY, next); } catch {}
    if (next === st.room) return;
    dotSeen();
    const keep = {};
    for (const k of FEED_KEYS) keep[k] = st[k];
    rooms[st.room] = keep;
    Object.assign(st, rooms[next] || freshFeed());
    st.room = next;
    st.epoch += 1;
    st.enter = true;
    st.glide = 0;
    st.reply = null;
    if (st.loaded) markNew();
    haptic?.('light');
    if (!R) return;
    R.roomBtn.innerHTML = roomBtnHtml();
    R.roomBtn.setAttribute('aria-label', $t('Язык чата: {0}', roomBy(st.room).name()));
    R.sub.textContent = subText();
    rbarSync();
    notice('');
    paint();
    if (st.loaded) place();
    showDown();
    st.busy = false; // опрос прежней комнаты — его ответ всё равно не примется (epoch)
    poll();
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
    toast?.(ok ? $t('Текст скопирован') : $t('Не удалось скопировать'), !ok);
  }
  // карточка игрока заменяет окно чата; закрыли её — обратно в чат (dismissSheet в app.js по S.wcReturn)
  async function profile(uid) {
    closeMenu();
    if (!openPlayer || !uid) return;
    try { await openPlayer(Number(uid)); } catch { return; }
    const sh = document.querySelector('#overlay .sheet');
    if (sh && !sh.querySelector('.world-room')) S.wcReturn = sh;
  }
  // к исходному сообщению: лента едет, оно подсвечивается (в лёгком режиме — без движения)
  function jumpTo(id) {
    const row = R?.list.querySelector(`.ux-wc-row[data-m="${id}"]`);
    if (!row) { toast?.($t('Сообщение уже удалено')); return; }
    const L = R.list;
    st.glide = 0;
    L.scrollTo({ top: Math.max(0, row.offsetTop - (L.clientHeight - row.offsetHeight) / 2), behavior: calm() ? 'auto' : 'smooth' });
    row.classList.remove('ux-wc-flash');
    void row.offsetWidth;
    row.classList.add('ux-wc-flash');
    clearTimeout(row._ft);
    row._ft = setTimeout(() => row.classList.remove('ux-wc-flash'), 1600);
  }
  function setRules(on) {
    st.rules = on;
    if (!R) return;
    R.rules.hidden = !on;
    R.rbtn.classList.toggle('on', on);
    R.rbtn.setAttribute('aria-expanded', String(on));
    R.rules.classList.remove('ux-in');
    if (on && !calm()) { void R.rules.offsetWidth; R.rules.classList.add('ux-in'); }
  }
  // «Назад» Telegram и Esc: сначала меню, потом правила, потом цитата — и только потом окно (app.js S.wcBack)
  function back() {
    if (closeMenu()) return true;
    if (st.rules) { setRules(false); return true; }
    return false;
  }

  // ---------- нажатия ----------
  function act(kind, el) {
    if (kind === 'ava') profile(el.dataset.id);
    else if (kind === 'room') openRoomMenu();
    else if (kind === 'roomSet') { closeMenu(); switchRoom(el.dataset.r); }
    else if (kind === 'quote') jumpTo(Number(el.dataset.id));
    else if (kind === 'down') { st.below = 0; glide(R.list); showDown(); }
    else if (kind === 'rules') setRules(!st.rules);
    else if (kind === 'rulesOk') setRules(false);
    else if (kind === 'menuX') closeMenu();
    else if (kind === 'mReply') startReply(menuFor);
    else if (kind === 'mCopy') { const m = menuFor; closeMenu(); if (m) copyText(m.raw); }
    else if (kind === 'mProfile') profile(menuFor?.uid);
    else if (kind === 'mDel') {
      if (!menuFor) return;
      // первое нажатие — вопрос на той же строке, второе — удалить
      if (!el.classList.contains('on')) {
        el.classList.add('on');
        el.innerHTML = `${TRASH}<span><b>${$t('Точно удалить?')}</b><small>${$t('Нажми ещё раз')}</small></span>`;
        haptic?.('light');
        const row = rowOf(menuFor);
        if (row) placeMenu(row);
        return;
      }
      removeMsg(menuFor);
    }
    else if (kind === 'rgo') { if (st.reply) jumpTo(st.reply.id); }
    else if (kind === 'rx') { st.reply = null; rbarSync(); }
  }
  // Смахнуть влево — ответ (сообщение едет за пальцем, справа проступает стрелка; дотянул — щелчок вибрации); подержать
  // палец — меню. Вертикальное движение — обычная прокрутка ленты.
  // pressed — меню открыто долгим нажатием: нажатие, которое придёт, когда палец отпустят, его не закрывает
  const T = { on: false, row: null, x: 0, y: 0, dir: '', armed: false, timer: 0, pressed: false };
  function touchStart(e) {
    clearTimeout(T.timer);
    T.on = false;
    T.pressed = false;
    if (e.touches.length !== 1 || !R) return;
    const row = e.target.closest('.ux-wc-row');
    if (!row || !row.dataset.m || e.target.closest('.ux-wc-ava')) return;
    const p = e.touches[0];
    Object.assign(T, { on: true, row, x: p.clientX, y: p.clientY, dir: '', armed: false });
    T.timer = setTimeout(() => {
      if (!T.on || T.dir) return;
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
      if (dx >= 0 || Math.abs(dx) < Math.abs(dy) * 1.25) { T.on = false; return; }
      T.dir = 'h';
      closeMenu();
      swipeAnim?.cancel();
      swipeAnim = null;
      const b = R.body.getBoundingClientRect(), r = T.row.getBoundingClientRect();
      R.swi.style.top = `${Math.round(r.top - b.top + r.height / 2)}px`;
      R.swi.style.setProperty('--sw', '0');
      R.swi.hidden = false;
    }
    if (e.cancelable) e.preventDefault();
    const d = Math.max(-SWIPE_MAX, Math.min(0, dx));
    T.row.style.transform = `translateX(${d.toFixed(1)}px)`;
    const k = Math.min(1, -d / SWIPE_AT);
    R.swi.style.setProperty('--sw', k.toFixed(3));
    if (k >= 1 && !T.armed) haptic?.('light');
    T.armed = k >= 1;
  }
  function touchEnd() {
    clearTimeout(T.timer);
    if (!T.on) return;
    T.on = false;
    if (T.dir !== 'h' || !R) return;
    T.dir = '';
    const row = T.row, from = row.style.transform;
    row.style.transform = '';
    if (!calm() && row.isConnected) swipeAnim = row.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3, .8, .3, 1)' });
    R.swi.hidden = true;
    if (T.armed) startReply(msgOfRow(row));
  }

  // ---------- окно ----------
  function open() {
    if (document.querySelector('#overlay .world-room')) return;
    // комната: какую выбирал, а в первый раз — по языку игры
    if (!st.room) st.room = pickRoom();
    try { st.rules = !localStorage.getItem(RULES_KEY); localStorage.setItem(RULES_KEY, '1'); } catch { st.rules = false; }
    // первый ответ сервера после входа ставит черту «Новые сообщения» заново (с тем, что пришло, пока окно было закрыто)
    st.enter = true;
    if (st.loaded) markNew();
    openSheet(roomHtml());
    const room = document.querySelector('#overlay .world-room');
    if (!room) return;
    room.closest('.sheet-wrap')?.classList.add('ux-wc-wrap');
    room.closest('.sheet')?.classList.add('ux-wc-sheet');
    const q = (s) => room.querySelector(s);
    R = { room, body: q('.ux-wc-body'), list: q('.ux-wc-list'), down: q('.ux-wc-down'), menu: q('.ux-wc-menu'), catch: q('.ux-wc-catch'), swi: q('.ux-wc-swi'),
      rules: q('.ux-wc-rules'), rbtn: q('.ux-wc-rbtn'), sub: q('.ux-wc-sub'), status: q('.ux-wc-status'), rbar: q('.ux-wc-rbar'), form: q('.ux-wc-say'),
      input: q('.ux-wc-say textarea'), send: q('.ux-wc-send'), left: q('.ux-wc-left'), roomBtn: q('.ux-wc-room') };
    const mine = R;
    dotSync(); // окно открыто — точки на значке нет
    R.input.value = st.draft;
    fit();
    sync();
    // уже знаем ленту (окно открывали) — она сразу на месте, с сервера — только новое
    if (st.loaded) place();

    // События окна — только пока оно открыто: закрытое (R уже null или открыто новое окно) их не получает. На iPhone
    // лента, ещё летевшая по инерции, присылала прокрутку уже после закрытия окна — сбой «R.list» у игрока (13.12.2026).
    const on = (el, type, fn, opt) => el.addEventListener(type, (e) => { if (R === mine) fn(e); }, opt);
    on(room, 'click', (e) => {
      // меню открыто долгим нажатием: «щелчок», который браузер присылает, когда палец отпустили, приходит уже в подложку
      // меню (или в пузырь) — это не нажатие, меню остаётся
      if (T.pressed) { T.pressed = false; if (e.target.closest('.ux-wc-catch, .ux-wc-row')) return; }
      const a = e.target.closest('[data-wc]');
      if (a && room.contains(a)) { act(a.dataset.wc, a); return; }
      const bub = e.target.closest('.ux-wc-bub');
      const row = bub?.closest('.ux-wc-row');
      if (!row?.dataset.m) return;
      if (String(window.getSelection?.() || '').trim()) return; // выделяют текст мышью
      if (menuFor && rowOf(menuFor) === row) closeMenu(); else openMenu(row);
    });
    on(room, 'contextmenu', (e) => {
      const row = e.target.closest('.ux-wc-row');
      if (!row?.dataset.m) return;
      e.preventDefault();
      if (!menuFor || rowOf(menuFor) !== row) openMenu(row);
    });
    on(room, 'keydown', (e) => {
      if (e.key === 'Escape') {
        if (back()) e.preventDefault();
        else if (st.reply) { e.preventDefault(); st.reply = null; rbarSync(); }
        return;
      }
      const bub = e.target.closest?.('.ux-wc-bub');
      if (bub && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openMenu(bub.closest('.ux-wc-row'), true); }
    });
    on(R.list, 'scroll', onScroll, { passive: true });
    on(R.list, 'touchstart', touchStart, { passive: true });
    on(R.list, 'touchmove', touchMove, { passive: false });
    on(R.list, 'touchend', touchEnd, { passive: true });
    on(R.list, 'touchcancel', touchEnd, { passive: true });
    on(R.form, 'submit', (e) => { e.preventDefault(); submit(); });
    on(R.input, 'input', () => { st.draft = R.input.value; fit(); sync(); });
    on(R.input, 'focus', () => closeMenu());
    on(R.input, 'keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
    // клавиатура, которая вместо Enter вставляет перенос строки (набор с подсказками), — тоже отправка
    on(R.input, 'beforeinput', (e) => { if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); submit(); } });
    // «Отправить» и крестик ответа не снимают курсор с поля — клавиатура телефона остаётся открытой
    on(R.form, 'mousedown', (e) => { if (e.target.closest('.ux-wc-send')) e.preventDefault(); });
    on(R.rbar, 'mousedown', (e) => { if (e.target.closest('.ux-wc-rbar-x')) e.preventDefault(); });
    // лента держится за низ: поменялась её высота (клавиатура, полоса ответа) — последнее сообщение остаётся у поля ввода
    const ro = window.ResizeObserver ? new ResizeObserver(() => {
      if (R !== mine || !mine.list.isConnected) return;
      const low = st.glide > performance.now() || st.fromBottom < 60;
      mine.list.scrollTop = Math.max(0, mine.list.scrollHeight - mine.list.clientHeight - (low ? 0 : st.fromBottom));
    }) : null;
    ro?.observe(R.list);
    // окно закрыли (или заменили другим) — опрос встаёт
    const overlay = document.querySelector('#overlay');
    const mo = new MutationObserver(() => {
      if (room.isConnected && room.closest('#overlay')) return;
      mo.disconnect();
      ro?.disconnect();
      clearTimeout(st.timer);
      clearTimeout(T.timer);
      T.on = false;
      menuFor = null;
      if (R === mine) { dotSeen(); R = null; }
      dotSync();
      if (S.wcBack === back) S.wcBack = null;
    });
    mo.observe(overlay, { childList: true });
    const sheet = room.closest('.sheet');
    if (sheet) mo.observe(sheet, { childList: true });
    S.wcBack = back;
    poll().then(schedule);
  }
  // вернулись в свёрнутую игру — сразу свежее
  document.addEventListener('visibilitychange', () => { if (R && !document.hidden) poll(); });
  return { open, news, room: pickRoom, dotSync };
}
