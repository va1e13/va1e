// Клиент мини-приложения. Без сборки и библиотек: строки HTML + делегирование кликов.
// Вся игровая логика и случайность — на сервере, здесь только показ и ввод.

import { $t, plural as i18nPlural, lang, setLang as saveLang, locale } from '/i18n.js';
import { createTutorial } from '/tutorial.js';
import * as fx from '/fx.js';
import * as scenes from '/scenes.js';
import * as bfx from '/battle-fx.js';
import * as abx from '/battle-abilities.js';
import * as snd from '/sound.js';
import { TAB_ICONS, STYLE_ICONS, RARITY_ICONS, ROLE_ICONS, VERSE_ICONS } from '/icons.js';
import { LOOKS, SEASON_LOOKS, seasonLook, PROFILE_BGS, SHOWCASES, EMOTE_PACKS, LOOK_SETS, EMOTE_V, emoteSrc, SKINS } from '/cosmetics.js';
import { createPhase2 } from '/phase2.js';
import { createGuild, NAV_GUILD } from '/guild.js';
import { createWorldChat, CHAT_ICON } from '/world-chat.js';
import { createItems } from '/items.js';
import { createStarGift } from '/star-gift.js';
import { createRoad } from '/road.js';
import { createWhatFor } from '/what-for.js';
import { createPay } from '/pay.js';
import { createDealBuild } from '/deal-build.js'; // акция-конструктор «Собери свою акцию» (10.12.2026)
import { createAbyss } from '/abyss.js';
import { createNewYear } from '/newyear.js'; // новогодний ивент «12 огней» (14.12.2026)
import { createSkins } from '/skins.js'; // наряды: раздел магазина под Лавкой, примерка, гардероб (14.12.2026)
import { hitPreview, hitOptions } from '/hit-preview.js';
import { apiCall, attempt, NET } from '/net.js';
import { SNAP_MS, SNAP_EASE, SLOP, lockDir, dragOffset, velocity, pickTarget, canStart, stillOk, neighbours, txOf, prebuildOrder, buildWait, liveCount, BUILD_GAP } from '/swipe.js';

const tg = window.Telegram?.WebApp;
const IN_TG = !!(tg && tg.initData);
const qs = new URLSearchParams(location.search);

const S = {
  me: null, roster: null, CARDS: {}, VERSES: {}, offset: 0,
  tab: 'arena', colTab: 'cards', fVerse: 'all', fRarity: 'all', fStyle: 'all', fRole: 'all',
  cCompact: (() => { try { return localStorage.getItem('uwuCompact') === '1'; } catch { return false; } })(),
  // коллекция: только открытые карты (09.11.2026), помнится на телефоне
  cOwned: (() => { try { return localStorage.getItem('uwuOwned') === '1'; } catch { return false; } })(),
  shop: null, ref: null,
  battle: null, shadow: null, sel: null, mode: null, animating: false, fast: false, autoSent: false, autoBattle: false,
  openingPack: false,
  scroll: {},
};

// ---------- dev-вход без Telegram ----------
let devUser = qs.get('u') || localStorage.getItem('devUser');
if (!IN_TG && !devUser) devUser = String(1000 + Math.floor(Math.random() * 9000));
if (!IN_TG) localStorage.setItem('devUser', devUser);
const devStart = qs.get('start') || null;

// ---------- ошибки у игроков (09.11.2026) ----------
// i18n:off — место и сообщение уходят в админку (errors.js узнаёт вылет по тексту «Игра перезагрузилась сама»)
// Сами сбои ловит и отправляет index.html (window.__uwuReport); здесь — где был игрок (__uwuPlace) и неожиданная
// перезагрузка: WebView упал (iPhone перезапускает игру сам) — страница открывается заново как reload, а метка «игра
// на экране» свежая. Метка в localStorage: при касании (не чаще раза в 3 с), когда поверх игры появляется сцена,
// при сворачивании и уходе со страницы (away — это не сбой).
const TAB_NAMES = { arena: 'Арена', gacha: 'Крутки', collection: 'Коллекция', shop: 'Магазин', profile: 'Профиль' };
function placeNow() {
  const sc = [...document.body.children].map((el) => (typeof el.className === 'string' && el.className.match(/\b([a-z0-9]+-wrap)\b/)?.[1]) || null).filter(Boolean).pop();
  const sheet = document.querySelector('#overlay .sheet h2')?.textContent?.trim().slice(0, 40);
  return [S.battle ? 'бой' : TAB_NAMES[S.tab] || S.tab, sheet && `окно «${sheet}»`, sc && `сцена ${sc}`].filter(Boolean).join(' · ');
}
window.__uwuPlace = placeNow;
let liveAt = 0;
// новогодний ивент (public/newyear.js): модуль создаётся ниже, рядом с Бездной; до этого — null (api() зовёт ny?.sync())
let ny = null;
// наряды (public/skins.js): модуль создаётся там же; до этого — null
let skins = null;
function liveMark(extra) {
  liveAt = Date.now();
  try { localStorage.setItem('uwuLive', JSON.stringify({ at: liveAt, place: placeNow(), ...extra })); } catch {}
}
try {
  const prev = JSON.parse(localStorage.getItem('uwuLive') || 'null');
  const nav = performance.getEntriesByType?.('navigation')?.[0];
  if (prev && !prev.away && Date.now() - prev.at < 60000 && nav?.type === 'reload') window.__uwuReport?.('reload', 'Игра перезагрузилась сама', '', '', prev.place);
} catch {}
// i18n:on
liveMark();
document.addEventListener('pointerdown', () => { if (Date.now() - liveAt > 3000) liveMark(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => liveMark(document.hidden ? { away: true } : undefined));
addEventListener('pagehide', () => liveMark({ away: true }));
new MutationObserver((list) => {
  if (list.some((m) => [...m.addedNodes].some((n) => typeof n.className === 'string' && /-wrap\b/.test(n.className)))) liveMark();
}).observe(document.body, { childList: true });

// ---------- утилиты ----------
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// общий чат: авы авторов — как везде (playerAva), карточка автора — та же, что из друзей (p2.openPlayer; haptic и p2 объявлены
// ниже — поэтому через функции)
const worldChat = createWorldChat({ S, esc, api, openSheet, playerAva, openPlayer: (id) => p2.openPlayer(id), toast, haptic: (k) => haptic(k) });
const fmt = (n) => Math.round(n).toLocaleString(locale());
const now = () => Date.now() + S.offset;
const sleep = (ms) => new Promise((r) => setTimeout(r, S.fast ? ms / 5 : ms));
const haptic = (kind = 'light') => { if (!fx.vibro) return; try { tg?.HapticFeedback?.impactOccurred(kind); } catch {} };
function fmtLeft(ms) {
  if (ms <= 0) return $t('сейчас');
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `${$t('{0} мин', m)}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${$t('{0} ч {1} мин', h, m % 60)}`;
  return `${$t('{0} д {1} ч', Math.floor(h / 24), h % 24)}`;
}
// Уведомление: значок по смыслу (ошибка, звезда, уровень, искры, осколки), выезд с пружиной,
// смахивается пальцем вбок.
// Экран ошибки с грустной проводницей: заголовок, понятный текст, «Попробовать снова» перезапускает игру.
function errScreen(title, text, inSheet) {
  return `<div class="boot boot-err">
    <img src="/visuals/mascot-offline.webp?v=2" alt="" width="512" height="468">
    <h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="err-btns"><button class="btn primary" onclick="location.reload()">${$t('Попробовать снова')}</button>${inSheet ? $t('<button class="btn" data-a="closeSheet">Закрыть</button>') : ''}</div>
  </div>`;
}
// Пропал интернет — плашка сверху, вернулся — плашка уходит.
function netBanner() {
  let el = document.getElementById('netOff');
  if (navigator.onLine !== false) { if (el) { el.classList.add('out'); setTimeout(() => el.remove(), 350); } return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'netOff';
  el.innerHTML = $t('<img src="/visuals/mascot-offline.webp?v=2" alt="" width="512" height="468"><span><b>Нет интернета</b>Игра продолжит, как только связь вернётся</span>');
  document.body.append(el);
}
addEventListener('offline', netBanner);
addEventListener('online', netBanner);

// Где встать уведомлениям (14.11.2026, проверка гильдий на профилях телефонов). Обычно — над нижним меню (#toast в
// style.css). В чате гильдии на этом месте строка ввода: уведомление («Не так быстро…», «Ты в гильдии…») ложилось прямо
// на поле и перехватывало нажатие по нему, пока не уйдёт, — в чате оно встаёт над строкой ввода. Клавиатура лежит
// поверх страницы (iPhone: окно не сжалось, меньше стала только видимая часть) — над клавиатурой: за ней его не видно.
function toastPlace() {
  const box = $('#toast');
  if (!box) return;
  const c = $('#content'), say = $('#overlay').innerHTML ? null : c?.querySelector(':scope.ux-g-chatc > .ux-g-say');
  const seen = Math.min(innerHeight, window.visualViewport?.height || innerHeight);
  // место строки ввода — по раскладке, а не по тому, где она нарисована: пока страница появляется, строка ещё едет
  const top = say ? c.getBoundingClientRect().top + say.offsetTop - (say.offsetParent === c ? 0 : c.offsetTop) : 0;
  const b = say ? `${Math.max(84, Math.round(innerHeight - top + 8))}px`
    : innerHeight - seen > 80 ? `${Math.round(innerHeight - seen + 12)}px` : '';
  if (box.style.bottom !== b) box.style.bottom = b;
}
function toast(text, err = false, tone = '') {
  toastPlace();
  // то же сообщение уже на экране — не плодим копию, а встряхиваем его и продлеваем показ
  const same = [...$('#toast').children].find((t) => t.classList.contains('tt') && !t.classList.contains('tt-out') && t.querySelector('.tt-text')?.textContent === text);
  if (same) {
    same.classList.remove('tt-bump'); void same.offsetWidth; same.classList.add('tt-bump');
    clearTimeout(same._leaveT); same._leaveT = setTimeout(same._leave, err ? 3200 : 2600);
    return;
  }
  // больше трёх сразу не держим — самое старое уходит
  const live = [...$('#toast').children].filter((t) => t.classList.contains('tt') && !t.classList.contains('tt-out'));
  if (live.length >= 3) live[0]._leave?.();
  const el = document.createElement('div');
  const kind = err ? 'err' : tone === 'star-toast' ? 'star' : tone === 'level-toast' ? 'lvl'
    : /искр|spark/i.test(text) ? 'spark' : /оск|shard/i.test(text) ? 'shard' : /крут|pull|ticket/i.test(text) ? 'ticket' : 'ok';
  const img = (n) => `<img class="tt-img" src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" decoding="async">`;
  const ic = { err: img('toast-err'), star: ICON.star.replace('<svg', '<svg style="fill:#ffd27a"'), lvl: '<span class="tt-exp">EXP</span>', spark: ICON.sparkN(toastSparks(text)),
    shard: ICON.shardOf('var(--r-epic)'), ticket: ICON.ticketStd, ok: img('toast-ok') }[kind]; // галочка и «!» — значки набора (17.11.2026)
  el.className = `tt tt-${kind} ${tone}`.trim();
  el.setAttribute('role', err ? 'alert' : 'status');
  el.innerHTML = `<i class="tt-ic" aria-hidden="true">${ic}</i><span class="tt-text"></span>`;
  el.querySelector('.tt-text').textContent = text;
  $('#toast').append(el);
  const leave = () => { if (!el.isConnected || el.classList.contains('tt-out')) return; el.classList.add('tt-out'); setTimeout(() => el.remove(), 260); };
  el._leave = leave;
  el._leaveT = setTimeout(leave, err ? 3200 : 2600);
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { x0 = e.clientX; el.setPointerCapture?.(e.pointerId); el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (x0 === null) return; const dx = e.clientX - x0; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(1 - Math.min(1, Math.abs(dx) / 140)); });
  const up = (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0; x0 = null; el.style.transition = '';
    if (Math.abs(dx) > 60) { el.style.transform = `translateX(${dx > 0 ? 400 : -400}px)`; el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }
    else {
      el.style.transform = ''; el.style.opacity = '';
      if (Math.abs(dx) < 8 && e.type === 'pointerup') leave(); // нажали на уведомление — уходит сразу, а не висит поверх кнопок
    }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
// icon — значок набора (visuals/icons): у «Задание выполнено» — свой (16.11.2026, хозяин игры: «сгеним картинку в нано банане
// в нашем стиле под это сообщение»), у «Все задания дня» — мешочек искр; с 17.11.2026 значок у каждой плашки («и давай все
// такие окна обновим и сгеним значки в нано банане под каждое» — про «Витрина обновлена» с лицом проводницы): новые —
// toast-*.webp, по умолчанию — toast-ok; лица проводницы на плашках больше нет
// action — обработчик нажатия по плашке (data-a; плашка «Тебе подарок!» открывает почту, 20.11.2026)
function rewardToast(text, title, icon = 'toast-ok', action = '') {
  snd.sfx('reward');
  const notice = document.createElement('div');
  notice.className = 'reward-toast';
  notice.setAttribute('role', 'status');
  if (action) { notice.dataset.a = action; notice.classList.add('rt-act'); }
  const face = `<img class="reward-ic" src="/visuals/icons/${icon || 'toast-ok'}.webp?v=1" alt="" width="160" height="160" decoding="async">`;
  notice.innerHTML = `<span class="reward-emblem ic" aria-hidden="true">${face}</span>
    <span class="reward-copy"><strong>${esc(title || text)}</strong>${title && text ? `<span>${esc(text)}</span>` : ''}</span>`;
  $('#toast').append(notice);
  setTimeout(() => notice.classList.add('reward-leaving'), 3400);
  setTimeout(() => notice.remove(), 3700);
}
// Плашка награды с тянкой (17.11.2026, хозяин игры: «вот эту плашку тож переделай» — было «+3 оск. Моне» с лицом
// проводницы): портрет в кольце цвета редкости и осколок её редкости на нём, «+3 осколка» полным словом, имя и полоска
// до открытия или до следующей звезды — доезжает от прежнего заполнения (S.me уже после покупки: api() кладёт me из
// ответа). Открылась — «Моне открыта!», редкость и верс. Лавка, Mythic дня, награда «на выбор».
function cardToast(id, n, { unlocked = false } = {}) {
  const c = S.CARDS[id];
  if (!c) return rewardToast(`+${n}`, '', 'shard-epic');
  snd.sfx('reward');
  const e = S.me?.cards?.[id] || {};
  const rc = `var(--r-${c.rarity})`;
  const need = !e.unlocked ? S.roster.rarity[c.rarity].unlock : e.starNeed || 0;
  const have = e.shards || 0, was = Math.max(0, have - n);
  const ready = e.unlocked && need > 0 && have >= need;
  const title = unlocked ? $t('{0} открыта!', esc(c.name)) : `+${fmt(n)} ${pl(n, 'осколок', 'осколка', 'осколков')}`;
  const sub = unlocked ? `${esc(S.roster.rarity[c.rarity].label)} · ${esc(S.VERSES[c.verse]?.name || '')}` : esc(c.name);
  const bar = unlocked || !need ? '' : `<span class="rt-prog${ready ? ' full' : ''}"><span class="rt-bar"><i style="--p:${Math.min(1, have / need).toFixed(3)};--p0:${Math.min(1, was / need).toFixed(3)}"></i></span>
    <em>${ready ? $t('хватает на звезду') : `${!e.unlocked ? $t('до открытия') : $t('до звезды')} ${fmt(have)}/${fmt(need)}`}</em></span>`;
  const el = document.createElement('div');
  el.className = 'reward-toast rt-card';
  el.style.setProperty('--rc', rc);
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="rt-ava" aria-hidden="true"><span class="rt-face">${avatarHtml(id)}</span><i class="rt-sh">${ICON.shardOf(rc)}</i></span>
    <span class="reward-copy"><strong>${title}</strong><span class="rt-name">${sub}</span>${bar}</span>`;
  $('#toast').append(el);
  setTimeout(() => el.classList.add('reward-leaving'), 3400);
  setTimeout(() => el.remove(), 3700);
}

// Подарок осколка в просьбу гильдии (19.11.2026, хозяин игры: «сделай окошко получше вид и анимацию легкую» — было
// обычное уведомление «Осколок подарен · +5 искр»): плашка награды с тянкой — портрет в кольце её редкости и её осколок,
// «тянка → кому», искры золотой фишкой. Движение разовое: кольцо вокруг портрета расходится, осколок подпрыгивает,
// стрелка подталкивается к нику, фишка выпрыгивает и по ней пробегает блик; из кнопки к кошельку летят три искры, и
// число в кошельке докручивается (в чате страница не перерисовывается). rect — где была кнопка «Подарить».
// Число искр в кошельке — по S.me, когда страница не перерисовывается (чат, вкладка «Битва»): через delay мс data-v →
// fx.countUps докручивает от прежнего; в конце — точно новое (если докрутки не было)
function walletBump(delay = 0) {
  const wallet = $('.wallet .chip-iskry'), num = wallet?.querySelector('.num');
  if (!num || !S.me) return;
  setTimeout(() => { if (num.isConnected) { num.dataset.v = String(Math.round(S.me.iskry)); fx.countUps(wallet); } }, delay);
  setTimeout(() => { if (num.isConnected) num.textContent = fmt(S.me.iskry); }, delay + 1200);
}
const GIFT_TO = '<svg viewBox="0 0 16 10" aria-hidden="true"><path d="M1 5h11.5M9 1.5L12.8 5 9 8.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function giftToast(id, nick, iskry, rect) {
  const c = S.CARDS[id];
  if (!c) return toast($t('Осколок подарен · +{0} искр', iskry));
  toastPlace();
  snd.sfx('gift');
  const rc = `var(--r-${c.rarity})`;
  const el = document.createElement('div');
  el.className = 'reward-toast rt-card rt-gift';
  el.style.setProperty('--rc', rc);
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="rt-ava" aria-hidden="true"><span class="rt-face">${avatarHtml(id)}</span><i class="rt-sh">${ICON.shardOf(rc)}</i></span>
    <span class="reward-copy"><strong>${$t('Осколок подарен')}</strong><span class="rt-name"><span class="rt-c">${esc(c.name)}</span><i class="rt-to">${GIFT_TO}</i><span class="rt-n">${esc(nick || '')}</span></span></span>
    <span class="rt-gain"><b>+${fmt(iskry)}</b><img src="/visuals/icons/iskra.webp?v=2" alt="" width="160" height="160" decoding="async"></span>`;
  $('#toast').append(el);
  const wallet = $('.wallet .chip-iskry');
  if (rect && wallet) fx.flyTo(rect, wallet, ICON.spark, 3);
  walletBump(rect ? 700 : 0);
  setTimeout(() => el.classList.add('reward-leaving'), 3000);
  setTimeout(() => el.remove(), 3300);
}

// Вспышка на кнопке награды и полёт значков к кошельку (искры) или к вкладке круток (крутки).
function claimFx(rect, r) {
  if (!rect || !r) return;
  fx.claimBurst(rect);
  if (r.iskry) fx.flyTo(rect, $('.wallet .chip-iskry'), ICON.spark, Math.min(10, 4 + Math.round(r.iskry / 150))); // не :last-child — за искрами в кошельке ещё крутки
  if (r.ticketsStd || r.ticketsVerse) fx.flyTo(rect, $(r.ticketsVerse ? '.wallet .tix.v' : '.wallet .tix.s') || $('.nav [data-t="gacha"] .nav-icon'), r.ticketsVerse ? ICON.ticket : ICON.ticketStd, 5, 'ticket');
}

function rewardSummary(reward) {
  const parts = [];
  // pick — награда из настроек (остров), picks — уже выданная (ответ сервера)
  if (reward.pick) parts.push(`${S.roster.rarity[reward.pick.rarity]?.label || ''} ${reward.pick.full ? $t('на выбор') : `${$t('×{0} оск.', reward.pick.count || 1)}`}`);
  if (reward.iskry) parts.push(`+${fmt(reward.iskry)} ${pl(reward.iskry, 'искра', 'искры', 'искр')}`);
  if (reward.ticketsStd) parts.push(`${$t('Стандартные крутки ×{0}', fmt(reward.ticketsStd))}`);
  if (reward.ticketsVerse) parts.push(`${$t('Крутки баннера ×{0}', fmt(reward.ticketsVerse))}`);
  if (reward.essence) parts.push(`${$t('+{0} эссенции', fmt(reward.essence))}`);
  if (reward.picks?.length) parts.push($t('Выбери карту'));
  return parts.join(' · ');
}

// Верс собран целиком: сравниваем с тем, что было собрано раньше, и показываем сцену,
// когда закроются другие показы (набор, Mythic, Legendary, карта открыта).
function doneVerses() {
  const left = new Set();
  for (const c of S.roster.cards) if (!c.special && !S.me.cards[c.id]?.unlocked) left.add(c.verse);
  const real = new Set(S.roster.cards.filter((c) => !c.special).map((c) => c.verse));
  return new Set(S.roster.verses.filter((v) => real.has(v.id) && !left.has(v.id)).map((v) => v.id));
}
function checkVerses() {
  const now = doneVerses();
  if (!S.doneVerses) { S.doneVerses = now; return; }
  for (const v of now) if (!S.doneVerses.has(v)) (S.verseQueue ||= []).push(v);
  S.doneVerses = now;
  if (S.verseQueue?.length) setTimeout(showVerseDone, 900);
}
async function showVerseDone() {
  if (S.showingVerse || !S.verseQueue?.length) return;
  if ($('.pk-wrap, .pull-res, .ux-fly-card, .my-wrap, .lg-wrap, .ul-wrap, .rv-wrap, .lv-wrap') || S.battle) { setTimeout(showVerseDone, 600); return; }
  S.showingVerse = true;
  const id = S.verseQueue.shift();
  const v = S.VERSES[id];
  const cards = S.roster.cards.filter((c) => c.verse === id && !c.special).map((c) => cardHtml(c.id, { noVerse: true }));
  await fx.verseComplete({ id, name: esc(v.name), color: v.color, cards, title: esc(S.me.profile.titleNames?.[`verse_${id}`] || '') });
  S.showingVerse = false;
  if (S.verseQueue.length) showVerseDone();
}

// Новый титул: сравниваем с тем, что игрок уже видел (запоминаем в телефоне, чтобы поймать и титулы,
// выданные, пока игра была закрыта). Титулы версов и сезонов показывают свои сцены, «Основатель» дают при входе.
const TITLE_OWN_SCENE = (k) => k === 'founder' || k.startsWith('verse_') || k.startsWith('season-');
function checkTitles() {
  const have = S.me?.profile?.titles;
  if (!have) return;
  const key = `uwuTitles:${S.me.id}`;
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  if (!Array.isArray(seen)) seen = S.titlesSeen || null;
  const save = () => { S.titlesSeen = [...have]; try { localStorage.setItem(key, JSON.stringify(have)); } catch {} };
  if (!seen) { save(); return; }
  const fresh = have.filter((k) => !seen.includes(k) && !TITLE_OWN_SCENE(k) && !(S.titleQueue || []).includes(k));
  save();
  if (!fresh.length) return;
  (S.titleQueue ||= []).push(...fresh);
  setTimeout(showTitleUp, 900);
}
async function showTitleUp() {
  if (S.showingTitle || !S.titleQueue?.length) return;
  if ($('.pk-wrap, .pull-res, .ux-fly-card, .my-wrap, .lg-wrap, .ul-wrap, .rv-wrap, .lv-wrap, .vc-wrap, .ia-wrap, .se-wrap, .ch-wrap, .fg-wrap, .gf-wrap, .tf-wrap, .su-wrap') || S.battle || S.showingVerse) { setTimeout(showTitleUp, 700); return; }
  S.showingTitle = true;
  const k = S.titleQueue.shift();
  // награда за титул (18.11.2026, «и за все награды сделай»): сервер выдал её вместе с титулом (me.titleRw) — в сцене фишками;
  // титул из админки — без награды. Без анимаций сцены нет — награда плашкой. «На выбор» — окно выбора после всех сцен
  const rw = S.me.titleRw?.includes(k) ? S.roster.titleRewards?.[k] : null;
  const ans = await fx.titleUnlock({ name: esc(S.me.profile.titleNames?.[k] || k), tl: titleStyle(k), sub: $t('Титул видно в профиле, у друзей и в таблице лидеров'), avatar: playerAva(myAva()),
    reward: rw ? levelRewardPills(rw).map((x) => `<span>${x}</span>`).join('') : '' });
  if (ans === 'wear') { await api('profile', { title: k }); render(); rewardToast($t('Титул надет'), '', 'toast-title'); }
  if (rw && matchMedia('(prefers-reduced-motion: reduce)').matches) rewardToast(rewardSummary(rw), $t('Награда за титул'), 'toast-title');
  if (rw?.pick) S.titlePick = true;
  S.showingTitle = false;
  if (S.titleQueue.length) showTitleUp();
  else if (S.titlePick) { S.titlePick = false; if (S.me.claims?.length) openClaims(); }
}
// TITLE_ART:begin — плашки титулов (18.11.2026, хозяин игры: «давай сгеним титулы для каждого свой на нано банане про»): у каждого
// титула своя картинка из Nano Banana Pro — visuals/titles/<ключ>.webp, концы с эмблемами не тянутся, середина тянется под
// название (border-image, стили — блок «Плашки титулов» в конце skin.css). Числа — [срез слева, срез справа, высота картинки,
// верх и низ рамки] в её точках; пишет их E:/uwu-trial/scenes/titles/cut_titles.py (лист, нарезка, заявки — там же). «Знаток»
// верса — по ключу verse_<верс>, сезонные — по виду (season-N-top10 / top100), ступени «Покорившей Бездну» (abyss2…, 06.12.2026) —
// её плашка, титул без своей картинки — default.
const TITLE_ART = { 'nyDawn': [122, 122, 132, 2, 129], 'nyIce': [152, 152, 132, 5, 129], 'absolute': [123, 123, 132, 18, 130], 'abyss': [68, 69, 132, 12, 123], 'beloved': [160, 158, 132, 0, 124], 'collector': [129, 129, 132, 0, 130], 'connoisseur': [125, 123, 132, 26, 124], 'default': [156, 156, 132, 1, 131], 'duelist': [130, 130, 132, 9, 125], 'fortress': [99, 98, 132, 0, 130], 'founder': [100, 99, 132, 31, 118], 'fullset': [145, 145, 132, 26, 116], 'generous': [117, 116, 132, 9, 125], 'goth': [150, 150, 132, 6, 128], 'guildLegend': [130, 130, 132, 36, 117], 'invincible': [129, 128, 132, 5, 126], 'legend': [146, 146, 132, 1, 131], 'mythic': [141, 140, 132, 6, 125], 'oldtimer': [108, 115, 132, 8, 130], 'olympus': [135, 141, 132, 0, 130], 'party': [118, 128, 132, 0, 131], 'queen': [116, 116, 132, 1, 131], 'season-top10': [113, 113, 132, 21, 104], 'season-top100': [103, 103, 132, 9, 94], 'shining': [96, 100, 132, 0, 131], 'snack': [112, 113, 132, 14, 129], 'soul': [106, 107, 132, 1, 130], 'teyvat': [109, 109, 132, 21, 111], 'throne': [89, 91, 132, 20, 122], 'tireless': [108, 112, 132, 12, 116], 'unstoppable': [186, 186, 132, 23, 127], 'verse_aot': [228, 114, 132, 21, 116], 'verse_bleach': [148, 148, 132, 17, 124], 'verse_csm': [120, 120, 132, 22, 106], 'verse_ft': [151, 151, 132, 26, 117], 'verse_genshin': [145, 145, 132, 21, 122], 'verse_jjk': [121, 121, 132, 20, 121], 'verse_kny': [132, 132, 132, 11, 106], 'verse_naruto': [173, 176, 132, 0, 130], 'verse_onepiece': [175, 174, 132, 30, 118], 'verse_opm': [162, 162, 132, 11, 122], 'verse_spare': [137, 137, 132, 2, 121], 'veteran': [135, 135, 132, 18, 123] };
// TITLE_ART:end
const titleArtKey = (k) => (!k ? null : TITLE_ART[k] ? k : /^season-\d+-top10$/.test(k) ? 'season-top10' : /^season-\d+-top100$/.test(k) ? 'season-top100'
  : /^abyss\d+$/.test(k) && TITLE_ART.abyss ? 'abyss' : TITLE_ART.default ? 'default' : null);
function titleStyle(k) {
  const f = titleArtKey(k), a = f && TITLE_ART[f];
  if (!a) return '';
  const [l, r, h, ft, fb] = a, q = (n) => (n / h).toFixed(3);
  return `--tl:url('/visuals/titles/${f}.webp?v=2');--tsl:${l};--tsr:${r};--tql:${q(l)};--tqr:${q(r)};--tot:${q(ft)};--tob:${q(h - 1 - fb)};--tfh:${q(fb - ft + 1)}`;
}
// плашка титула: своя картинка, если есть, иначе прежняя сиреневая с ромбиком
function titlePlate(k, name, cls = '') {
  const st = titleStyle(k);
  return `<span class="pp2-title${st ? ' tl' : ''}${cls ? ` ${cls}` : ''}"${st ? ` style="${st}"` : ''}><span>${name}</span></span>`;
}
// Титул целиком — везде (01.12.2026, хозяин игры прислал карточку игрока с «Неудержи…»: «пофикси титул чтоб влезал везде»,
// потом: «под аватар не надо оставь в том же месте просто умести уменьши плашку и текст мб»). Не влезло название — плашка
// ужимается на своём месте: сначала меньше --tf — меньше эмблемы на концах (их ширина — доля высоты плашки) и поля, текст тот
// же (у плашки шрифт max(12px, --tf × .56), у ленты сцены «Новый титул» — --tf × .5); упёрлись в --tf-min — дальше вся плашка
// мельче вместе с текстом, до --tf-font (skin.css, блок TITLEFIT01: везде 12 px — там места хватает, в колонке паспорта рядом с
// рамкой-образом, 113–130 px, — меньше). Подгоняет наблюдатель за DOM: новая плашка подгоняется сама, звать ничего не надо;
// заново — при смене размера окна и когда догрузились шрифты; плашку, которой нет на экране (display: none), — когда появится.
// На пачку плашек — три замера: сброс → замер → класс ttl-fit (в паспорте он даёт плашке зайти на поля) → замер → расчёт →
// проверка (округления могут оставить доли пикселя — тогда ещё чуть меньше).
const TF_SEL = '.pp2-title.tl, .tu-ribbon.tl';
const tfIO = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  const vis = es.filter((e) => e.isIntersecting).map((e) => e.target);
  vis.forEach((el) => tfIO.unobserve(el));
  fitTitles(vis);
}) : null;
function tfMeasure(el) {
  const s = el.firstElementChild, cs = getComputedStyle(el);
  const w = parseFloat(cs.width), h = parseFloat(cs.height); // в пикселях раскладки: transform их не трогает
  if (!s || !(w > 0)) return null;
  // место для текста — ширина плашки без концов (border-image — это рамка) и полей: у ленты сцены текст не обрезается, а
  // вылезает за неё — его коробка тогда шире места
  const px = (p) => parseFloat(cs[p]) || 0;
  const sw = w - px('borderLeftWidth') - px('borderRightWidth') - px('paddingLeft') - px('paddingRight');
  // ширина текста — по Range: scrollWidth округляет, а многоточие встаёт и от доли пикселя. Range меряет на экране, с
  // transform (окно ещё въезжает) — делим на его масштаб; лента сцены разворачивается из scaleX(0) — тогда по коробке текста
  const kx = el.getBoundingClientRect().width / w;
  if (kx > 0.2) {
    const r = document.createRange();
    r.selectNodeContents(s);
    const tw = r.getBoundingClientRect().width / kx;
    return { w, h, tw, sw, over: tw > sw + 0.02 };
  }
  const tw = Math.max(s.scrollWidth, s.offsetWidth); // целые пиксели — и сравнение с запасом в полпикселя
  return { w, h, tw: tw + 0.5, sw, over: tw > sw + 0.5 };
}
const tfVar = (el, name, def) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || def;
// В несколько строк — где можно (--tf-lines, колонка паспорта: до трёх): одной строкой вышло бы мельче 9 px («Знаток «Клинок,
// рассекающий демонов»» — около 5 px) — тогда название в две строки покрупнее, а не влезло и в две — в три. Плашка — во всю
// ширину, что ей можно (класс ttl-wrap, skin.css), полоса — под строки (--tf = строк × 1,05 × шрифт + 1), концы — по её высоте.
// Шрифт — сверху вниз по полпикселя до lo, пока не влезет; нигде не вышло — остаётся одна строка.
function wrapLines(el, lo, most) {
  el.classList.add('ttl-wrap');
  const s = el.firstElementChild;
  for (let n = 2; n <= most; n++) {
    for (let f = 11; f >= lo; f -= 0.5) {
      const band = n * 1.05 * f + 1;
      el.style.fontSize = `${f}px`;
      el.style.setProperty('--tf', `${band}px`);
      const m = tfMeasure(el);
      if (m && !m.over && s.offsetHeight <= band + 0.5) return true;
    }
  }
  el.classList.remove('ttl-wrap');
  return false;
}
function fitTitles(list) {
  list = [...new Set(list)].filter((el) => el.isConnected);
  if (!list.length) return;
  for (const el of list) { el.style.removeProperty('--tf'); el.style.removeProperty('font-size'); el.classList.remove('ttl-fit', 'ttl-wrap'); }
  const over = list.filter((el) => {
    const m = tfMeasure(el);
    if (!m) tfIO?.observe(el);
    return m?.over;
  });
  over.forEach((el) => el.classList.add('ttl-fit'));
  let left = [];
  for (const el of over) {
    const m = tfMeasure(el);
    if (!m?.over) continue; // поля паспорта уже дали места
    // --tf в пикселях — как есть; у ленты сцены оно clamp(…) (переменная не вычисляется) — тогда по высоте: она = --tf / --tfh
    const cs = getComputedStyle(el), v = cs.getPropertyValue('--tf').trim();
    const tf0 = /^[\d.]+px$/.test(v) ? parseFloat(v) : m.h * (parseFloat(cs.getPropertyValue('--tfh')) || 1);
    const min = Math.min(tf0, tfVar(el, '--tf-min', 15)), fMin = Math.min(12, tfVar(el, '--tf-font', 12));
    const f0 = parseFloat(getComputedStyle(el.firstElementChild).fontSize) || 12;
    const c = f0 > 12.01 ? f0 / tf0 : 0; // шрифт = c × --tf, пока не упрётся в 12 px
    const per = (m.w - m.sw) / tf0, tw12 = (m.tw * 12) / f0; // концы и поля — на пиксель --tf; текст при 12 px
    let tf = (m.w - 1 - tw12) / per; // с запасом в пиксель
    if (c && c * tf > 12) tf = (m.w - 1) / (per + (c * m.tw) / f0);
    tf = Math.floor(tf * 4) / 4;
    if (tf >= min) el.style.setProperty('--tf', `${Math.min(tf0 - 0.25, tf)}px`);
    else {
      // и на --tf-min не влезло: вся плашка мельче вместе с текстом — как при --tf-min, только уменьшенная
      const f1 = Math.floor(((12 * (m.w - 1)) / (per * min + tw12)) * 4) / 4;
      // несколько строк — если в них шрифт крупнее, чем одной строкой, или одной строкой не влезает и на --tf-font
      const most = tfVar(el, '--tf-lines', 1);
      if (f1 < 9 && most > 1 && wrapLines(el, f1 >= fMin ? f1 + 0.01 : fMin, most)) continue;
      const f = Math.max(fMin, f1);
      el.style.setProperty('--tf', `${(min * f) / 12}px`);
      el.style.fontSize = `${f}px`;
    }
    left.push(el);
  }
  for (let n = 0; n < 3 && left.length; n++) {
    left = left.filter((el) => tfMeasure(el)?.over);
    for (const el of left) {
      const tf = parseFloat(el.style.getPropertyValue('--tf')), f = parseFloat(el.style.fontSize) || 12;
      const min = tfVar(el, '--tf-min', 15), fMin = Math.min(12, tfVar(el, '--tf-font', 12));
      if (tf - 0.5 >= min && !el.style.fontSize) el.style.setProperty('--tf', `${tf - 0.5}px`);
      else if (f - 0.25 >= fMin) { el.style.fontSize = `${f - 0.25}px`; el.style.setProperty('--tf', `${(min * (f - 0.25)) / 12}px`); }
    }
  }
}
{
  const found = (recs) => {
    const out = [];
    for (const r of recs) for (const n of r.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.matches(TF_SEL)) out.push(n);
      else if (n.firstElementChild) out.push(...n.querySelectorAll(TF_SEL));
    }
    if (out.length) fitTitles(out);
  };
  // экраны и окна — в #app и #overlay; сцены (как «Новый титул») кладутся прямо в body — у него только свои дети, без
  // поддерева: бой (#battle) тоже ребёнок body и внутри меняется постоянно — его не слушаем
  const mo = new MutationObserver(found);
  for (const id of ['app', 'overlay']) { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true, subtree: true }); }
  mo.observe(document.body, { childList: true });
  const all = () => fitTitles([...document.querySelectorAll(TF_SEL)]);
  let t = 0;
  addEventListener('resize', () => { clearTimeout(t); t = setTimeout(all, 150); });
  document.fonts?.addEventListener?.('loadingdone', all);
}
// «#1 сезона» (27.11.2026, хозяин игры: «просто #1 сезона текст куда то и чтоб после каждого сеза передовалась эта тема»):
// метка того, кто закончил прошлый сезон первым по кубкам — весь следующий сезон, потом переходит к новому первому
// (сервер: me.champ, champ в карточке игрока и у соперника в бою; game/season.js). Стоит рядом с титулом: в паспорте
// профиля, в карточке игрока (phase2.js) и на заставке перед боем (fx.vsIntro рисует такую же). Стили — блок CHAMP27 в
// конце skin.css
const champTag = (on) => (on ? `<b class="champ-tag"><i>${$t('#1 сезона')}</i></b>` : '');

// Новый уровень показываем сразу, а если идёт бой — после выхода из него.
function queueLevelUp(from, to) {
  S.levelUp = { from: S.levelUp?.from ?? from, to };
  if (!S.battle) setTimeout(showLevelUp, 650);
}
function showLevelUp() {
  if (!S.levelUp || S.battle) return;
  const lv = S.levelUp;
  S.levelUp = null;
  fx.levelUp({ ...lv, perks: levelUpPerks(lv.from, lv.to) });
}
// Сцена «Новый уровень»: что пришло — награда за каждый взятый уровень (levelReward: искры, билеты, тянка на выбор; сервер уже
// выдал) одной суммой фишками со значками; что открылось — новое кольцо аватара на 5/10/20/30, обмен с друзьями с 10-го
function levelUpPerks(from, to) {
  const sum = { iskry: 0, ticketsVerse: 0, picks: {} };
  const perks = [];
  for (let L = from + 1; L <= to; L++) {
    const r = levelReward(L);
    if (r) { sum.iskry += r.iskry || 0; sum.ticketsVerse += r.ticketsVerse || 0; if (r.pick) sum.picks[r.pick.rarity] = (sum.picks[r.pick.rarity] || 0) + 1; }
    if ([5, 10, 20, 30].includes(L)) perks.push($t('Новое кольцо аватара'));
    if (L === (S.roster.trade?.minLevel || 10)) perks.push($t('Обмен осколками с друзьями'));
  }
  const got = [...levelRewardPills({ iskry: sum.iskry, ticketsVerse: sum.ticketsVerse }).map((p, k) => (k === 0 && sum.iskry ? p.replace(/(<img[^>]*>)/, '$1+') : p)),
    ...Object.entries(sum.picks).map(([rar, n]) => `${pickIcon(rar)}${$t('{0} на выбор', S.roster.rarity[rar].label)}${n > 1 ? ` ×${n}` : ''}`)];
  return [...got.map((g) => `<span class="lv-got">${g}</span>`), ...new Set(perks)];
}

// opts.silent — без всплывашки при ошибке (для фоновых запросов вроде сохранения обучения).
// ---------- состав карт и арт ----------
// art1 — основной арт карты, art2 — второй (если есть). В c.art лежит тот, что показывать сейчас:
// весь интерфейс берёт картинку из c.art, поэтому арт переключается в одном месте.
function setRoster(data) {
  S.roster = data;
  for (const c of data.cards) { c.art1 = c.art; S.CARDS[c.id] = c; }
  // боссы Испытаний (09.11.2026): в коллекции их нет (там только roster.cards) — в S.CARDS они ради боя и экрана Испытаний
  for (const c of data.bosses || []) { c.art1 = c.art; S.CARDS[c.id] = c; }
  for (const v of data.verses) S.VERSES[v.id] = v;
  S.artSig = null;
  applyArt();
}
// Второй арт открывается Преображением: у моей преображённой карты в c.art тот арт, что выбран в её карточке
// («Прежний» / «Новый», по умолчанию новый). Чужие карты (бой, профиль игрока) cardHtml берёт по unit.alt, аватары
// игроков — по avatarAlt. Второй арт чужой карты виден, только если у смотрящего эта тянка тоже преображена (11.12.2026,
// хозяин игры: «пока у игрока не открыт 2 арт у какой либо карты он не мог видеть эти карты не у соперников ни у живых в
// профиле нигде пока у него самого он не открыт»): до своего Преображения он видит её с первым артом — у соперниц в бою,
// в профилях, чатах, списках и гильдии; все они берут чужой арт через artOf. Переключатель в настройках «Отключить 18+
// арты» (me.firstArt, 09.11.2026) — у смотрящего первый арт везде, даже у преображённых карт: и своих, и чужих.
const firstArt = () => !!S.me?.firstArt;
const altOn = (c, e) => !!(c.art2 && !firstArt() && e?.red && e.art !== 1);
// второй арт этой тянки открыт у меня самого: моя карта преображена (какой арт на ней выбран — не важно)
const altMine = (id) => !!S.me?.cards?.[id]?.red;
// арт чужой карты: alt — флаг владельца (преображена и не возвращён прежний); второй — только если открыт и у меня
const artOf = (c, alt) => (alt && !firstArt() && c.art2 && altMine(c.id) ? c.art2 : c.art1);
function applyArt() {
  if (!S.roster) return;
  const cards = S.me?.cards || {};
  let sig = `${firstArt() ? 1 : 0}:`;
  for (const c of S.roster.cards) if (altOn(c, cards[c.id])) sig += c.id + ',';
  if (sig === S.artSig) return;
  S.artSig = sig;
  for (const c of S.roster.cards) c.art = altOn(c, cards[c.id]) ? c.art2 : c.art1;
}
// Смена арта 1 ↔ 2 (в карточке преображённой тянки) — на каждой её копии на экране свой «свайп»:
// старый арт уезжает в сторону переключения и расплывается, новый въезжает размытым и становится чётким,
// на стыке клубится сиреневая дымка. Размытие — заранее размытые копии картинок (канвас, один раз на картинку),
// анимируются только transform и opacity, без filter.
const BLUR = new Map();
function blurOf(src) {
  if (!src) return Promise.resolve(null);
  if (!BLUR.has(src)) {
    BLUR.set(src, loadImg(src).then((img) => {
      if (!img) return null;
      const W = 48, H = 72, step = (w, h, from) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        if (from) g.drawImage(from, 0, 0, w, h);
        return c;
      };
      const a = step(W, H);
      const k = Math.max(W / img.width, H / img.height); // как object-fit: cover
      a.getContext('2d').drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
      return step(W, H, step(12, 18, a)).toDataURL('image/jpeg', 0.75); // ужали и растянули — мягкое размытие
    }).catch(() => null));
  }
  return BLUR.get(src);
}
let puffUrl = null;
function puffSprite() {
  if (puffUrl) return puffUrl;
  const N = 128, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const rnd = (x, y) => x + Math.random() * (y - x);
  for (let i = 0; i < 28; i++) {
    const ang = Math.random() * Math.PI * 2, d = rnd(0, 30), x = N / 2 + Math.cos(ang) * d, y = N / 2 + Math.sin(ang) * d, r = rnd(14, 36);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, Math.random() < 0.3 ? `rgba(255,200,244,${rnd(0.16, 0.3)})` : `rgba(240,226,255,${rnd(0.14, 0.28)})`);
    grd.addColorStop(1, 'rgba(240,226,255,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  puffUrl = cv.toDataURL('image/webp', 0.85);
  document.documentElement.style.setProperty('--dm-puff', `url("${puffUrl}")`);
  return puffUrl;
}
const onScreen = (r) => r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
// до перерисовки: копии текущего арта видимых карт, у которых арт сменится
function artSnapshot(only) {
  const out = new Map();
  if (fx.reduced) return out;
  for (const el of document.querySelectorAll('.card[data-cid]')) {
    if ((only && el.dataset.cid !== only) || !S.CARDS[el.dataset.cid]?.art2 || !onScreen(el.getBoundingClientRect())) continue;
    const m = el.querySelector(':scope > .media, :scope > .ph');
    if (!m) continue;
    const copy = m.cloneNode(true);
    const v = copy.querySelector('video');
    if (v) { // видео не перезапускаем — вместо него его кадр-постер
      const poster = v.getAttribute('poster');
      if (poster) { const img = document.createElement('img'); img.src = poster; img.alt = ''; v.replaceWith(img); } else v.remove();
    }
    copy.querySelectorAll('img').forEach((i) => { i.loading = 'eager'; });
    copy.classList.add('dm-old');
    if (!out.has(el.dataset.cid)) out.set(el.dataset.cid, []);
    out.get(el.dataset.cid).push(copy);
  }
  return out;
}
const srcIn = (node) => node?.querySelector('img')?.getAttribute('src') || node?.querySelector('video')?.getAttribute('poster') || null;
const dmLayer = (cls, bg) => { const d = document.createElement('i'); d.className = `dm-layer ${cls}`; if (bg) d.style.backgroundImage = `url("${bg}")`; return d; };
// размытые копии готовим не дольше 0,15 с: что не успело (новая картинка ещё грузится) — без размытия,
// новая картинка тогда проявится по ходу свайпа, как только загрузится
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
const PUFFS = [{ x: 50, y: 30, s: 1 }, { x: 44, y: 58, s: 1.25 }, { x: 56, y: 84, s: 0.9 }];
async function playArtSwap(snap, mode) {
  if (!snap.size) return 0;
  const dir = mode === 2 ? 1 : -1, lite = fx.lite;
  const jobs = [];
  for (const el of document.querySelectorAll('.card[data-cid]')) {
    const old = snap.get(el.dataset.cid)?.shift();
    if (!old || jobs.length >= 24) continue;
    const media = el.querySelector(':scope > .media, :scope > .ph');
    if (!media || !onScreen(el.getBoundingClientRect())) continue;
    media.after(old); // старый арт закрывает новый, пока тот грузится
    jobs.push({ el, media, old, locked: el.classList.contains('locked') });
  }
  if (!jobs.length) return 0;
  if (lite) { // слабый телефон — просто быстро сменить
    for (const j of jobs) {
      j.old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'both' });
      setTimeout(() => j.old.remove(), 340);
    }
    return jobs.length;
  }
  puffSprite();
  await within(Promise.all(jobs.map(async (j) => {
    if (j.locked) return;
    await Promise.all([blurOf(srcIn(j.old)).then((u) => { j.oldBlur = u; }), blurOf(srcIn(j.media)).then((u) => { j.newBlur = u; })]);
  })), 150);
  const D = 720, sx = 26 * dir;
  const move = { duration: D, easing: 'cubic-bezier(.65,0,.25,1)' };
  const outK = [{ transform: 'translateX(0) scale(1)' }, { transform: `translateX(${-sx}%) scale(1.06)` }];
  const inK = [{ transform: `translateX(${sx}%) scale(1.08)` }, { transform: 'translateX(0) scale(1)' }];
  for (const j of jobs) {
    if (!j.old.isConnected) continue; // успели перерисовать ещё раз
    const ob = dmLayer('dm-blur', j.oldBlur), nb = dmLayer('dm-blur', j.newBlur);
    const puffs = PUFFS.map(() => dmLayer('dm-puff'));
    j.old.after(ob, nb, ...puffs);
    // старый: уезжает и расплывается
    j.old.animate(outK, { ...move, fill: 'both' });
    j.old.animate([{ opacity: 1 }, { opacity: 0, offset: 0.42 }, { opacity: 0 }], { duration: D, fill: 'both' });
    ob.animate(outK, { ...move, fill: 'both' });
    ob.animate([{ opacity: 0 }, { opacity: 1, offset: 0.26 }, { opacity: 0, offset: 0.62 }, { opacity: 0 }], { duration: D, fill: 'both' });
    // новый: въезжает размытым и становится чётким
    nb.animate(inK, { ...move, fill: 'both' });
    nb.animate([{ opacity: 0 }, { opacity: 0, offset: 0.16 }, { opacity: 1, offset: 0.46 }, { opacity: 0 }], { duration: D, fill: 'both' });
    j.media.animate(inK, { ...move, fill: 'backwards' });
    j.media.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: D, fill: 'backwards' });
    // дымка на стыке: клубы расходятся и тают
    puffs.forEach((p, i) => {
      const c = PUFFS[i];
      p.style.left = `${c.x}%`;
      p.style.top = `${c.y}%`;
      const rot = (Math.random() * 30 + 10) * dir;
      p.animate([
        { transform: `translate(-50%, -50%) translateX(${24 * dir}%) scale(${0.45 * c.s}) rotate(0deg)`, opacity: 0 },
        { opacity: 0.95, offset: 0.35 },
        { transform: `translate(-50%, -50%) translateX(${-42 * dir}%) scale(${1.75 * c.s}) rotate(${rot}deg)`, opacity: 0 },
      ], { duration: D + 120, delay: i * 45, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'both' });
    });
    setTimeout(() => [j.old, ob, nb, ...puffs].forEach((e) => e.remove()), D + 260);
  }
  return jobs.length;
}

// В админке бота поменяли карты или арт — сервер сообщает новую версию ростера, перечитываем его один раз.
let rosterReload = null;
function reloadRoster() {
  rosterReload ||= fetch('/api/roster' + (lang() === 'en' ? '?lang=en' : '')).then((r) => r.json()).then((r) => { if (r.ok) setRoster(r.data); }).catch(() => {}).finally(() => { rosterReload = null; });
  return rosterReload;
}

async function api(name, body = {}, opts = {}) {
  const headers = { 'content-type': 'application/json', 'x-lang': lang() }; // сервер отвечает на языке игры (server/i18n.js)
  if (IN_TG) headers['x-init-data'] = tg.initData;
  else {
    headers['x-dev-user'] = devUser;
    if (devStart) headers['x-dev-start'] = devStart;
  }
  const LOST = $t('Связь с игрой пропала. Закрой игру и открой снова через кнопку «Играть» в боте.');
  // короткий обрыв связи запрос переживает сам: повторы с той же меткой до NET.window (public/net.js, 03.12.2026);
  // окно «Нет связи с игрой» — только если связь так и не вернулась
  const j = (await apiCall(name, headers, body)) || { ok: false, error: LOST };
  const levelWas = S.me?.level;
  if (j.me) { S.me = j.me; S.offset = j.me.now - Date.now(); }
  if (j.me?.rosterVer !== undefined && S.roster && j.me.rosterVer !== S.roster.ver) await reloadRoster();
  if (levelWas && j.me && j.me.level > levelWas) queueLevelUp(levelWas, j.me.level);
  if (j.me && S.roster) { checkVerses(); checkTitles(); checkMail(); ny?.sync(); }
  if (!j.ok) {
    // quiet(текст) — ошибки, которые вызывающий покажет сам (pay.js: почту не приняли — причина под полем почты)
    if (!opts.silent && !opts.quiet?.(j.error || '')) {
      // связь пропала — окно с проводницей, а не короткое уведомление, которое легко пропустить
      if (j.error === LOST) openSheet(errScreen($t('Нет связи с игрой'), navigator.onLine === false ? $t('Пропал интернет. Как только он вернётся, нажми «Попробовать снова».') : LOST, true));
      else toast(j.error || $t('Ошибка'), true);
      fx.notifyHaptic('error');
    }
    const e = new Error(j.error); e.shown = true; throw e;
  }
  return j.data;
}

// ---------- обучение ----------
const tut = createTutorial({
  S, api, toast,
  render: () => render(),
  setTab: (t) => { S.tab = t; render(); },
  reopenCard: () => { if (S.lastCard && $('#overlay').innerHTML) openCard(S.lastCard); },
  // обучение гильдий (16.11.2026): открыть раздел страницы гильдии, есть ли он, какой открыт сейчас (public/guild.js —
  // объявлен ниже, потому функциями); fmt — числа с разрядами
  guildTab: (t) => gd.tourTab(t), guildHas: (t) => gd.tourHas(t), guildTabNow: () => gd.tourNow(), fmt: (n) => fmt(n),
});

// ---------- иконки ----------
// Значки в стиле картинок (манга): контур тушью #160b2a под заливкой, плоская основа, одна тень и один блик.
// Кубок, звезда, корона и осколок берут цвет из CSS (fill), искры и билеты — свои цвета.
// цвета ролей на значке карты — те же, что у названия навыка роли (.skill-name.sk-* в fx.css)
const ROLE_TINT = { star: '#ffd27a', muse: '#ec8fff', rebel: '#b77cff', icon: '#ff3fd9' };
const ICON = {
  spark: '<svg viewBox="0 0 24 24"><g stroke="#160b2a" stroke-width="2.3" stroke-linejoin="round" paint-order="stroke" fill="#ffd27a"><path d="M10.4 2.6Q11.8 10.6 19.4 12Q11.8 13.4 10.4 21.4Q9 13.4 1.4 12Q9 10.6 10.4 2.6Z"/><path d="M19.2 2.1Q19.7 4.4 22 4.9Q19.7 5.4 19.2 7.7Q18.7 5.4 16.4 4.9Q18.7 4.4 19.2 2.1Z"/></g><path fill="#e8a33a" d="M10.4 12H19.4Q11.8 13.4 10.4 21.4Z"/><path fill="#fff3c4" d="M10.4 2.6Q9 10.6 1.4 12H10.4Z"/><path fill="#fff" d="M9.4 7.6l.5-2.6.4 2.6z"/></svg>',
  ticket: '<svg viewBox="0 0 24 24"><path fill="#d9a6ff" stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke" d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5V10a2 2 0 0 0 0 4v3.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5V14a2 2 0 0 0 0-4z"/><path fill="#b77de8" d="M3 15h18v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path fill="#ff5fa8" d="M15.4 5h1.7v14h-1.7z"/><rect x="4.7" y="6.5" width="9" height="1.3" rx=".65" fill="#fff" fill-opacity=".75"/><path fill="#160b2a" d="M9.4 8.4l1.1 2.2 2.4.35-1.75 1.7.42 2.4-2.17-1.14-2.16 1.14.41-2.4-1.75-1.7 2.42-.35z"/></svg>',
  ticketStd: '<svg viewBox="0 0 24 24"><path fill="#9ad8ff" stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke" d="M3 6.5A1.5 1.5 0 0 1 4.5 5h15A1.5 1.5 0 0 1 21 6.5V10a2 2 0 0 0 0 4v3.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5V14a2 2 0 0 0 0-4z"/><path fill="#5fb0ec" d="M3 15h18v2.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path fill="#2f7fd0" d="M15.4 5h1.7v14h-1.7z"/><rect x="4.7" y="6.5" width="9" height="1.3" rx=".65" fill="#fff" fill-opacity=".75"/><path fill="#160b2a" d="M9.4 8.4l1.1 2.2 2.4.35-1.75 1.7.42 2.4-2.17-1.14-2.16 1.14.41-2.4-1.75-1.7 2.42-.35z"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><g stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke"><path d="M6.8 4.6H3.6v2.4a4.2 4.2 0 0 0 3.9 4.2l.4-1.7A2.5 2.5 0 0 1 5.5 7V6.3h1.3z"/><path d="M17.2 4.6h3.2v2.4a4.2 4.2 0 0 1-3.9 4.2l-.4-1.7A2.5 2.5 0 0 0 18.5 7V6.3h-1.3z"/><path d="M6.6 3h10.8v5.4a5.4 5.4 0 0 1-10.8 0z"/><path d="M10.7 13.6h2.6v3.4h-2.6z"/><path d="M7.6 17h8.8a1.1 1.1 0 0 1 1.1 1.1V21h-11v-2.9A1.1 1.1 0 0 1 7.6 17z"/></g><path fill="#000" fill-opacity=".22" d="M13.7 3h3.7v5.4a5.4 5.4 0 0 1-4.3 5.3 6.6 6.6 0 0 0 .6-2.8z"/><path fill="#000" fill-opacity=".22" d="M13.6 17h2.8a1.1 1.1 0 0 1 1.1 1.1V21h-3.9z"/><path fill="#fff" fill-opacity=".8" d="M8.4 4.4h1.5v3.9a3 3 0 0 0 .6 1.8l-1 .9a4.3 4.3 0 0 1-1.1-2.7z"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke" d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18.3 5.5 22l1.7-7.4-5.7-5 7.5-.7z"/><path fill="#000" fill-opacity=".22" d="M12 13l10.5-3.4-5.7 5 1.7 7.4L12 18.3z"/><path fill="#fff" fill-opacity=".55" d="M12 2L9 8.9 1.5 9.6 12 13z"/></svg>',
  crown: '<svg viewBox="-1.2 -1.2 26.4 18.4"><path stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke" d="M2 14L0 3l6 4 6-7 6 7 6-4-2 11z"/><path fill="#000" fill-opacity=".22" d="M12 0l6 7 6-4-2 11H12z"/><path fill="#fff" fill-opacity=".5" d="M0 3l6 4 6-7v5.5L6 9.6z"/><circle cx="12" cy="10" r="1.7" fill="#ff5fa8" stroke="#160b2a" stroke-width=".9"/><circle cx="6.5" cy="10.6" r="1.05" fill="#ff5fa8" stroke="#160b2a" stroke-width=".8"/><circle cx="17.5" cy="10.6" r="1.05" fill="#ff5fa8" stroke="#160b2a" stroke-width=".8"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="16" height="16"><path stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>',
  shard: '<svg viewBox="0 0 24 24"><path stroke="#160b2a" stroke-width="2.2" stroke-linejoin="round" paint-order="stroke" d="M13 1.5L18.5 7L16.8 18.6L10.8 22.6L5.6 16.6L7.4 5Z"/><path fill="#fff" fill-opacity=".6" d="M13 1.5L7.4 5L12.6 6.6Z"/><path fill="#fff" fill-opacity=".2" d="M7.4 5L5.6 16.6L11.4 17L12.6 6.6Z"/><path fill="#000" fill-opacity=".22" d="M18.5 7L16.8 18.6L11.4 17L12.6 6.6Z"/><path fill="#000" fill-opacity=".38" d="M16.8 18.6L10.8 22.6L11.4 17Z"/></svg>',
  style: STYLE_ICONS,
  // значок роли на карте (10.11.2026, под значком стиля): тот же контурный знак роли, что в карточке тянки, в цвете роли
  role: Object.fromEntries(Object.entries(ROLE_ICONS).map(([k, svg]) => [k, svg.replace('stroke="currentColor"', `stroke="${ROLE_TINT[k]}"`)])),
};
// осколок нужного цвета и «карта на выбор» (рубашка с кристаллом) — для наград
ICON.shardOf = (c) => ICON.shard.replace('<svg', `<svg style="fill:${c}"`);
// Красно-чёрная звезда Преображения и эссенция — с градиентом. Градиенты определены один раз на странице
// (#uwu-rb, #uwu-ess в svgDefs), значки ссылаются на них. У звезды светлая кайма: без неё она теряется на тёмных артах.
const STAR_PATH = 'M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18.3 5.5 22l1.7-7.4-5.7-5 7.5-.7z';
ICON.starRed = `<svg viewBox="-1 -1 26 26" class="st-red"><path fill="none" stroke="#ff9aa5" stroke-width="3.4" stroke-linejoin="round" d="${STAR_PATH}"/><path fill="url(#uwu-rb)" stroke="#160b2a" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke" d="${STAR_PATH}"/><path fill="#fff" fill-opacity=".45" d="M12 2L9 8.9 1.5 9.6 12 13z"/></svg>`;
ICON.essence = '<svg viewBox="0 0 24 24" class="ess-ic"><path fill="url(#uwu-ess)" stroke="#160b2a" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke" d="M12 1.5l6.5 7L12 22.5 5.5 8.5z"/><path fill="#fff" fill-opacity=".55" d="M12 1.5L8.4 8.5H12z"/><path fill="#000" fill-opacity=".3" d="M18.5 8.5L12 22.5V8.5z"/></svg>';
const RB_STOPS = '<stop offset="0" stop-color="#ff4a5c"/><stop offset=".45" stop-color="#b0001e"/><stop offset="1" stop-color="#160006"/>';
(function svgDefs() {
  if (document.getElementById('uwu-defs')) return;
  const box = document.createElement('div');
  box.innerHTML = `<svg id="uwu-defs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="uwu-rb" x1="0" y1="0" x2="0" y2="1">${RB_STOPS}</linearGradient>
    <linearGradient id="uwu-ess" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6b7a"/><stop offset=".5" stop-color="#b0001e"/><stop offset="1" stop-color="#1a0007"/></linearGradient></defs></svg>`;
  document.body.prepend(box.firstChild);
})();
// Энергия Испытаний — розовая молния тушью
ICON.bolt = '<svg viewBox="0 0 24 24" class="bolt-ic"><path stroke="#160b2a" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke" d="M13.5 1.5L4 13.5h6.5L9 22.5l10-12.5h-6.6z"/><path fill="#fff" fill-opacity=".45" d="M13.5 1.5L4 13.5h3.2z"/></svg>';
// сердечко «Избранная» (разбор коллекции 16.11.2026) — как остальные значки: контур тушью под заливкой, тень, блик;
// первый путь — само сердце (кнопка «не избранная» рисует только его контур светлым, skin.css .fav-b)
ICON.heart = '<svg viewBox="0 0 24 24" class="heart-ic"><path class="hb" fill="#ff5aa5" stroke="#160b2a" stroke-width="2" stroke-linejoin="round" paint-order="stroke" d="M12 20.6s-7.4-4.5-9.3-9.1C1.4 8.3 3.4 5 6.7 5c2 0 3.6 1.1 5.3 3.1C13.7 6.1 15.3 5 17.3 5c3.3 0 5.3 3.3 4 6.5-1.9 4.6-9.3 9.1-9.3 9.1z"/><path class="hs" fill="#000" fill-opacity=".22" d="M12 20.6s7.4-4.5 9.3-9.1c.9-2.2.4-4.4-1.1-5.6.4 1.5.3 3.1-.4 4.6-1.7 4-7 7.6-7.8 8.1z"/><path class="hs" fill="#fff" fill-opacity=".6" d="M5.9 7.2c-1.1.4-1.8 1.5-1.7 2.7.7-1.1 1.7-1.8 2.9-2.1-.3-.4-.8-.6-1.2-.6z"/></svg>';
// Ряд из пяти звёзд: после Преображения красно-чёрные (звёзды карты 6–10) заменяют золотые слева направо.
function starsHtml(stars, light) {
  if (!stars) return '';
  const red = Math.max(0, Math.min(5, stars - 5)), n = Math.min(5, stars);
  return light ? `<div class="stars lt${stars >= 5 ? ' full' : ''}${red ? ' tf' : ''}">${'<i class="r"></i>'.repeat(red)}${'<i></i>'.repeat(n - red)}</div>`
    : `<div class="stars${red ? ' tf' : ''}">${ICON.starRed.repeat(red)}${ICON.star.repeat(n - red)}</div>`;
}
// Можно Преобразить или взять следующую красно-чёрную звезду прямо сейчас (метка в коллекции, список в Перековке).
function tfReady(e) {
  const m = S.me;
  if (!e?.unlocked || !m) return false;
  if (e.transform) return e.level >= e.transform.level && (m.essence || 0) >= e.transform.essence && m.iskry >= e.transform.iskry;
  return !!(e.essNeed && e.shards >= e.starNeed && (m.essence || 0) >= e.essNeed);
}
ICON.cardOf = (c) => `<svg viewBox="0 0 24 30" fill="${c}"><path fill="none" stroke="#160b2a" stroke-width="2.4" d="M4 1h16a3 3 0 013 3v22a3 3 0 01-3 3H4a3 3 0 01-3-3V4a3 3 0 013-3z"/><path fill-opacity=".35" d="M4 1h16a3 3 0 013 3v22a3 3 0 01-3 3H4a3 3 0 01-3-3V4a3 3 0 013-3z"/><path fill="#000" fill-opacity=".25" d="M12 1h8a3 3 0 013 3v22a3 3 0 01-3 3h-8z"/><path fill="none" stroke="${c}" stroke-width="2" d="M4 2h16a2 2 0 012 2v22a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2z"/><path fill="#fff" fill-opacity=".35" d="M4 2h16a2 2 0 012 2v1.5H2V4a2 2 0 012-2z"/><g transform="translate(3 5) scale(.75)">${ICON.shard.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`;
// Значки нижнего меню в манга-стиле: сиреневая заливка в два тона с жёсткой границей, контур тушью,
// белая грань-блик и розовый огонёк. Активная вкладка цветная, остальные приглушены в CSS.
const NAV_ICONS = {
  arena: '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><path fill="url(#nvA)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round" d="M8.6 9.6h6.8V21H8.6zM2.6 13.2h6V21h-6zM15.4 15.2h6V21h-6z"/><path fill="#fff" fill-opacity=".4" d="M9.6 10.6h1.8v9.4H9.6zM3.6 14.2h1.4V20H3.6zM16.4 16.2h1.4V20h-1.4z"/><path fill="#ff9ce8" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round" d="M12 2.4l.95 2.35 2.35.95-2.35.95L12 9l-.95-2.35-2.35-.95 2.35-.95z"/></svg>',
  gacha: '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><rect x="5" y="2.6" width="14" height="18.8" rx="2.3" fill="url(#nvG)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round"/><path fill="#fff" fill-opacity=".35" d="M6.4 4.4h1.6v15.2H6.4z"/><path fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round" d="M12 6.6l3.2 5.4-3.2 5.4-3.2-5.4z"/><path fill="#ff9ce8" d="M12 8.6l1.9 3.4L12 12z"/></svg>',
  collection: '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><rect x="8.6" y="2.6" width="12" height="16" rx="2" transform="rotate(12 14.6 10.6)" fill="#843c9c" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round"/><rect x="3.4" y="5" width="12" height="16.4" rx="2" fill="url(#nvC)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round"/><path fill="#fff" fill-opacity=".35" d="M4.8 6.6h1.5v13.2H4.8z"/><path fill="#ff9ce8" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round" d="M9.4 17.2c-2.7-1.8-3.4-2.7-3.4-4.1a1.9 1.9 0 0 1 3.4-1.1 1.9 1.9 0 0 1 3.4 1.1c0 1.4-.7 2.3-3.4 4.1z"/></svg>',
  shop: '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><path fill="none" stroke="#2a0c4c" stroke-width="3.2" stroke-linecap="round" d="M8.5 9.4V6.6a3.5 3.5 0 0 1 7 0v2.8"/><path fill="none" stroke="#ecc6ff" stroke-width="1.5" stroke-linecap="round" d="M8.5 9.4V6.6a3.5 3.5 0 0 1 7 0v2.8"/><path fill="url(#nvS)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round" d="M4.4 8.4h15.2l1 12.8H3.4z"/><path fill="#fff" fill-opacity=".38" d="M5.6 9.6h1.5l-.5 10.4H5z"/><path fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round" d="M12 11.4l2 2.6-2 2.6-2-2.6z"/></svg>',
  profile: '<svg viewBox="0 0 24 24"><defs><linearGradient id="nvP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><circle cx="12" cy="12" r="9.6" fill="url(#nvP)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="9.8" r="3.3" fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round"/><path fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9" stroke-linejoin="round" d="M6 18.4a6.3 6.3 0 0 1 12 0 8.6 8.6 0 0 1-12 0z"/><path fill="#fff" fill-opacity=".4" d="M5.2 8.4A7.6 7.6 0 0 1 9.6 3.6l.5 1.2a6.4 6.4 0 0 0-3.7 4.1z"/></svg>',
};
NAV_ICONS.guild = NAV_GUILD; // вкладка «Гильдия» (public/guild.js)
// 16.11.2026, хозяин игры: «добавь все новые значки что мы седня генили в места где они используются». Строчные значки — кубок,
// осколки по редкостям, эссенция, корона капитана — теперь картинки набора visuals/icons (Nano Banana Pro, рисовка как у сундука).
// Класс ic-inl — размер от шрифта строки: у прежних SVG его задавали правила «… svg», к картинке они не относятся. SVG-версии
// остались там, где из них собираются картинки-фоны для CSS (lightIcons у мелких карт) — ICON.shardSvg, ICON.style.
const ICI = (n, cls = '') => `<img class="ic-img ic-inl${cls ? ` ${cls}` : ''}" src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" decoding="async">`;
// Значки версов — картинки Nano Banana Pro (16.11.2026, «нарисуй значки каждому версу в нано банане в нашем стиле» + «и для все
// тоже»): visuals/icons/verse-<id>.webp, у каждого верса его узнаваемая вещь, «all» — веер карт для «Все», неизвестный верс —
// «особые». Линейные VERSE_ICONS (icons.js) остались признаком «верс известен» (тема окна по версу)
const VICON = (id) => `<img class="v-img" src="/visuals/icons/verse-${(VERSE_ICONS[id] || id === 'all') ? id : 'special'}.webp?v=1" alt="" width="160" height="160" decoding="async">`;
// Имя тянки в тесных местах (подпись под кружком, «капитан …», перековка) — первое слово: «Мэй Тэруми» → «Мэй». Имя из двух
// коротких слов — целиком (30.11.2026, «Геншин Импакт»: иначе «Е Лань» и «Цзы Бай» выходили «Е» и «Цзы»; так же теперь
// «Сой Фон», «Мэй Мэй», «Бэби 5»)
const shortName = (n) => { const w = String(n).split(' '); return w.length === 2 && n.length <= 7 ? n : w[0]; };
const SHARD_OF = Object.fromEntries(Object.entries(fx.RARITY_COLOR).flatMap(([r, c]) => [[c, r], [`var(--r-${r})`, r]]));
ICON.shardSvg = ICON.shardOf;
ICON.shardOf = (c) => (SHARD_OF[c] ? ICI(`shard-${SHARD_OF[c]}`) : ICON.shardSvg(c));
ICON.trophy = ICI('trophy');
ICON.essence = ICI('essence', 'ess-ic');
ICON.crown = ICI('crown-tiara');
// искра — тоже картинка набора (17.11.2026, хозяин игры про ценники и паки магазина: «давай для этого всего сделаем новые значки
// в нано банане в нашем стиле»); прежний SVG — ICON.sparkSvg
ICON.sparkSvg = ICON.spark;
// Одна блёстка — icons/iskra.webp (17.11.2026, отдельной картинкой Nano Banana Pro): кошелёк и «У тебя» (хозяин игры: «а здесь
// единичная искорка была»), полёт искр, украшения кнопок. У суммы — по её размеру (fx.sparkKey; «а здесь тройную искру сделай а
// одиночную ставь везде где меньше 200»): меньше 200 — одна, от 200 — россыпь из трёх icons/iskry.webp. В строке — ICON.sparkN(n),
// значком наград — RWS(n)
ICON.spark = ICI('iskra', 'ic-spark');
ICON.sparkN = (n) => ICI(fx.sparkKey(n), 'ic-spark');
// сколько искр в уведомлении: число перед «искр» / «spark», иначе первое число
const toastSparks = (t) => { const m = /(\d[\d\s]*?)\s*(?:искр|spark)/i.exec(t) || /\d[\d\s]*/.exec(t); return m ? Number((m[1] ?? m[0]).replace(/\D/g, '')) : 0; };
const STYLE_IC = (s) => ICI(`style-${s}`); // стили в тексте и на плашках (на мелких картах — прежние SVG-фоны lightIcons)
// значки ролей в листе Испытаний («Навыки босса»): у Бунтарки — огонёк, как и в её SVG
const ROLE_IC = { star: 'role-star', rebel: 'flame', muse: 'role-muse', icon: 'role-icon' };
// карточка тянки (16.11.2026, «все это перерисуй в нашем стиле в нано банано»): роли в метке и навыке — те же значки ROLE_IC,
// редкость — rarity-<редкость>, характеристики — зеркальце набора (Красота) и stat-<характеристика>, лист card-a/card-b
const STAT_IC = (k) => `/visuals/icons/${k === 'beauty' ? 'beauty' : `stat-${k}`}.webp?v=1`;
const RARITY_ORDER = ['mythic', 'legendary', 'epic', 'rare', 'common'];
const rIdx = (r) => RARITY_ORDER.indexOf(r);

// Слой частиц для острова, обложки баннера или фона верса: n штук с разбросом по месту и времени.
const motes = (n) => Array.from({ length: n }, (_, k) => `<i style="--m:${k};--x:${(k * 37 + 11) % 100}%;--y:${(k * 53 + 7) % 100}%;--d:${((k * 0.73) % 5).toFixed(2)}s;--s:${(0.7 + ((k * 29) % 10) / 16).toFixed(2)}"></i>`).join('');
// Время для отрицательной задержки: медленный дрейф фона не начинается заново, когда экран перерисовался.
const driftT = () => ((Date.now() / 1000) % 60).toFixed(1);
// ---------- вторая фаза: друзья, обмен, перековка, сезон (public/phase2.js) ----------
const p2 = createPhase2({
  S, api, toast, now, IN_TG, tg, ICON, rIdx, esc, fmt, fmtLeft, priceRub: (p) => priceRub(p),
  render: (soft, quiet) => render(soft, quiet), animIn: (s, d) => animIn(s, d), tabDir: (a, t) => tabDir(a, t), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(),
  cardHtml: (id, o) => cardHtml(id, o), tfReady: (e) => tfReady(e), avatarHtml: (id) => avatarHtml(id), playerAva: (p) => playerAva(p), playerAvaCard: (p, o) => playerAvaCard(p, o), myAva: () => myAva(), openBattle: (b) => openBattle(b),
  islandArt: (i) => `/islands/${fx.islandScene(i).id}.webp?v=${fx.islandV(fx.islandScene(i).id)}`,
  claimFx: (rect, r) => claimFx(rect, r),
  skel: (k) => skel(k),
  shareCard: (id, el, brag) => shareCard(id, el, brag),
  shareSeason: (report) => shareOverview('season', null, report),
  hsArrows: () => HS_ARROWS, // стрелки ленты (объявлены ниже — отдаём при отрисовке)
  nextMskMidnight: () => nextMskMidnight(), // до сброса дневных лимитов перековки
  titlePlate: (k, n, c) => titlePlate(k, n, c), // плашка титула (своя картинка у каждого)
  champTag: (on) => champTag(on), // метка «#1 сезона» рядом с титулом
  wfCard: (p) => wf.cardMark(p), // «?» на рамке аватара: за что титул и рамка этого игрока (what-for.js)
  frameFx: (f) => frameFx(f), // анимация рамки на карте-аватаре
  shortName, // имя тянки в тесных местах («Е Лань», «Цзы Бай» — целиком)
});
// ---------- гильдии (public/guild.js) ----------
const gd = createGuild({
  S, api, toast, now, IN_TG, tg, ICON, esc, fmt,
  render: (soft) => render(soft), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(),
  playerAva: (p) => playerAva(p), skel: (k) => skel(k), idle: () => fx.isIdle(), haptic: (k) => haptic(k),
  openPlayer: (id) => p2.openPlayer(id), // «Профиль» в меню сообщения чата гильдии (28.11.2026)
  // доска гильдии (часть «б», public/guild-board.js): карты объявлений, вход в бой, окно обмена с участником
  cardHtml: (id, o) => cardHtml(id, o), openBattle: (b, intro) => openBattle(b, intro),
  // смотреть чужой дружеский бой гильдии (19.11.2026, разбор чата, п. 12); окошко «Осколок подарен» (просьбы, п. 11)
  watchBattle: (bid, kind) => watchBattle(bid, kind), giftToast: (id, nick, n, rect) => giftToast(id, nick, n, rect),
  // строка фраз над полем ввода листается мышью, как ряды версов: стрелки ленты и их видимость (объявлены ниже — функциями)
  hsArrows: () => HS_ARROWS, hsUpdate: () => hsUpdate(),
  // вкладка «Битва» (разбор 19.11.2026, п. 12): полёт награды, праздник итога, число в кошельке
  flyTo: (r, el, ic, n) => fx.flyTo(r, el, ic, n), celebrate: (c) => fx.celebrate(c), walletBump: (ms) => walletBump(ms),
  busy: () => !!(S.battle || S.openingPack || tut.isBlocking?.()),
  sfx: (k) => snd.sfx(k), notifyHaptic: (k) => fx.notifyHaptic(k),
  tradeOpen: (p) => { S.player = p; return H.tradeOpen({ id: p.id }); },
  // стикеры чата гильдии — эмоции из боя: список и названия (объявлены ниже — потому функциями), голос (sound.js)
  emoIds: () => emoDeck(), emoKnown: () => EMO_ALL, // в лотке чата — колода, показать — любые (наборы акций, 26.11.2026)
  emoName: (id) => emoName(id), emote: (id) => snd.emote(emoVoice(id)), emoteLoad: () => snd.emoteVoicesLoad([...new Set(EMO_ALL.map(emoVoice))]),
  // живые стикеры в чате (как в бою): emoLive — сыграть ролик на картинке и голос в такт, emoLiveLoad — ролики заранее
  emoLive: (img, id, voice) => emoLiveImg(img, id, voice), emoLiveLoad: () => emoAnimLoad(emoDeck()),
  // часть «г» (public/guild-war.js): время до конца, значок и подпись вещи (items.js, объявлен ниже — потому
  // функциями), выход из боя на вкладку «Битва»
  fmtLeft: (ms) => fmtLeft(ms), itemIcon: (k, q) => itm.icon(k, q), itemLabel: (k, q) => itm.label(k, q),
  // магазин гильдии (19.11.2026): что даёт вещь и сколько их у игрока (окно вещи), «Надеть на тянку» после покупки
  itemMeta: (k, q) => itm.meta(k, q), itemWear: (k, q) => itm.wear(k, q),
  // сцена открытия сундука (fx.chestOpen): сундук недели и шкатулка с вещью магазина гильдии (19.11.2026)
  chestScene: (o) => fx.chestOpen(o),
  // вторая пачка разбора вкладки «Битва» (19.11.2026): портреты тянок и значки набора (окно атаки), слоты команд и тема
  // дня (выбор состава атаки), сторис итога битвы (как «Поделиться» командой)
  avatarHtml: (id, alt) => avatarHtml(id, alt), IC: (n) => IC(n), slotName: (t, i) => slotName(t, i), hasSlots: () => hasSlots(), mainSlot: () => mainSlot(),
  teamPowerOf: (ids) => teamPowerOf(ids), themeTag: (ids) => themeTag(ids), showStoryImage: (jpg, o) => showStoryImage(jpg, o), loadImg: (src) => loadImg(src),
  leaveBattle: () => { closeSheet(); closeBattle(); },
  // «Как устроена гильдия» — обучение гильдий заново (public/tutorial.js)
  guildTour: () => tut.tour(),
});
// ---------- вещи для карт (public/items.js; гильдии, часть «в») ----------
const itm = createItems({
  S, api, toast, ICON, esc,
  render: (soft) => render(soft), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(),
  reopenCard: (id) => openCard(id),
  // надели вещь: числа характеристик в карточке докручиваются, как после прокачки
  feedback: (before) => { const sheet = $('.sheet.card-sheet'); if (sheet) fx.upgradeFeedback(sheet, 'level', before); },
  haptic: (k) => haptic(k), sfx: (k) => snd.sfx(k), avatarHtml: (id) => avatarHtml(id),
});
// ---------- подарки за звёзды (public/star-gift.js, 20.11.2026) ----------
// IC, RWS, pl и значок автобоя объявлены ниже — потому функциями
// ---------- акция-конструктор «Собери свою акцию» (public/deal-build.js, 10.12.2026): карточка с плитками-переключателями,
// набор «из оставленных частей» (bd.eff) и поле parts запросов покупки (bd.args) — их берут магазин, оплата и подарок ----------
const bd = createDealBuild({
  S, esc, fmt, toast, ICON,
  pl: (...a) => pl(...a), IC: (n) => IC(n), haptic: (k) => haptic(k), locale: () => locale(),
});
const sg = createStarGift({
  S, api, esc, fmt, toast, ICON, fx, IN_TG, tg, locale,
  pl: (...a) => pl(...a), IC: (n) => IC(n), RWS: (n) => RWS(n), autoIcon: () => ICON_AUTO,
  render: (soft) => render(soft), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(),
  playerAva: (p) => playerAva(p), packPick: (p) => packPick(p), rewardToast: (...a) => rewardToast(...a),
  wheelIc: () => ny?.WHEEL_IC || '', // новогодний ивент: значок вращения рулетки (public/newyear.js)
  itemMystery: (q) => itemMystery(q), itemPct: (q) => itemPct(q), itemQName: (q) => itemQName(q), // вещь наугад («Дары Тейвата»)
  priceRub: (p) => priceRub(p), // цена в рублях у русского игрока (20.11.2026) — на кнопках подарка
  payGift: (p, to) => pay.giftOpts(p, to), // способы оплаты в окне «Подарить?» (public/pay.js; '' — только звёзды)
  packFor: (p) => bd.eff(p), packArgs: (p) => bd.args(p), // акция-конструктор: набор из оставленных частей и parts запроса
});
// ---------- оплата деньгами (public/pay.js, 20.11.2026): ЮKassa — СБП и карты РФ, lava.top — PayPal и иностранные карты ----------
const pay = createPay({
  S, api, esc, fmt, toast, ICON, IN_TG, tg,
  pl: (...a) => pl(...a), IC: (n) => IC(n), haptic: (k) => fx.notifyHaptic(k),
  render: (soft) => render(soft), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(),
  buyStars: (id) => H.buyStars({ id }), packScene: (id, iskry) => packScene(id, iskry), openClaims: () => openClaims(),
  buyMark: () => buyMark(), // вещь наугад набора акции (04.12.2026): что было до покупки — сцена покажет, какая выпала
  giftWho: (to) => sg.who(to), giftAsk: (id, to) => sg.ask(id, to), giftSent: (id, r) => sg.sentById(id, r),
  packFor: (p) => bd.eff(p), packArgs: (p) => bd.args(p), // акция-конструктор: набор из оставленных частей и parts запроса
});
// ---------- путь наград (public/road.js, 26.11.2026): дорога с плитками-наградами между островами ----------
// IC, значки наград и итог боя объявлены ниже — потому функциями
const road = createRoad({
  S, api, esc, fmt, fx, ICON, toast,
  IC: (n) => IC(n), rewardBadges: (r) => rewardBadges(r), rewardSummary: (r) => rewardSummary(r), rewardToast: (...a) => rewardToast(...a),
  openClaims: (first) => openClaims(first), openSheet: (h) => openSheet(h), closeSheet: () => closeSheet(), showUnder: () => sheetUnderOff(), haptic: (k) => haptic(k),
  myAva: () => playerAva(myAva()), render: (soft, quiet) => render(soft, quiet),
  // друзья на шкале (27.11.2026): их авы и карточка друга — та же, что из «Друзей»; её закрытие возвращает в путь (road.dismiss)
  playerAva: (p) => playerAva(p), openPlayer: (id) => p2.openPlayer(id),
  // окно над окном (28.11.2026): путь ждёт под карточкой друга и выбором тянки, а не пересобирается после них
  keepSheet: (on) => sheetKeep(on), sheetBack: () => sheetBack(),
  leaveBattle: () => H.battleClose(), // из итога боя: бой закрывается, как по «На арену»
  sfx: (...a) => snd.sfx(...a), // окно-итог «Забрать всё» (разбор пути 27.11.2026)
});
// ---------- «За что» у титулов и рамок (public/what-for.js, 01.12.2026): значок «?» и плашка-подсказка рядом с ним ----------
const wf = createWhatFor({
  S, esc, fmt, haptic: (k) => haptic(k), titlePlate: (...a) => titlePlate(...a), frames: () => FRAMES,
  verseProgress: () => verseProgress(), rewardPills: (r) => levelRewardPills(r),
});
// Вещь наугад в наборе акции («Дары Тейвата», 04.12.2026: у набора item — только качество, вид выпадает при оплате):
// пустое гнездо цвета качества с «?», процент и подпись — карточка акции и окно «Подарить?» (star-gift.js). Какая выпала —
// packScene узнаёт по разнице вещей: buyMark запоминает их перед покупкой (S.buyItems), itemDrop сравнивает после
const itemPct = (q) => Math.round((S.roster?.items?.pct?.[q - 1] ?? [0.04, 0.07, 0.1][q - 1] ?? 0) * 100);
const itemQName = (q) => [$t('бронзовая вещь наугад'), $t('серебряная вещь наугад'), $t('золотая вещь наугад')][q - 1] || '';
const itemMystery = (q) => `<span class="it-mys"><img src="/visuals/items/socket-${q}.webp?v=1" alt="" width="192" height="192" decoding="async"><b>?</b></span>`;
const buyMark = () => { S.buyItems = S.me?.items?.have ? JSON.parse(JSON.stringify(S.me.items.have)) : null; };
function itemDrop(q) {
  const was = S.buyItems, have = S.me?.items?.have;
  S.buyItems = null;
  if (!q || !was || !have) return null;
  const k = Object.keys(have).find((x) => (have[x]?.[q - 1] || 0) > (was[x]?.[q - 1] || 0));
  return k ? { kind: k, q } : null;
}
// Сцена покупки (после оплаты звёздами или деньгами): пак раскрывается, искры летят в счётчик в шапке. pack — данные
// набора из магазина (после оплаты его в S.shop.packs уже может не быть: разовый набор), без него — по id
function packScene(id, iskry, pack = bd.eff(S.shop?.packs?.find((p) => p.id === id) || S.shop?.gifts?.find((p) => p.id === id))) {
  const chip = $('.top .num[data-k="iskry"]')?.closest('.chip');
  const isPass = pack?.pass || id === 'pass'; // из окна сезона — лавка могла ещё не загрузиться
  const drop = itemDrop(pack?.item?.q); // вещь наугад набора акции — какая выпала (null — не узнать)
  // новогодний ивент (14.12.2026): вращения рулетки и наряд — своя надпись и картинка; акции ивента — их общая картинка (art).
  // Картинка вращений — свой барабан ny-spin (15.12.2026, хозяин игры: «давай нарисуем в нано банане 3 на безлимите тут именно для
  // вращения рулетки»; было — сундук ny-xmas)
  if (pack?.nyTickets || pack?.skin) {
    const sk = pack.skin && SKINS[pack.skin];
    return fx.purchaseScene({ img: sk ? sk.sm : `/visuals/stars/ny-spin.webp?v=1`, title: pack.nyTickets ? $t('Вращения рулетки твои') : $t('Наряд «{0}» твой', esc($t(sk?.name || ''))),
      sub: pack.nyTickets ? $t('+{0} — крути барабан в окне ивента', pack.nyTickets) : $t('Надень его в карточке тянки'), iskry: 0, target: null });
  }
  if (pack?.art) id = pack.art;
  const title = pack?.sub ? $t('Подписка «Блеск» оформлена') : isPass ? $t('Премиум-пропуск открыт') : pack?.starter ? $t('Стартовый набор твой') : pack?.deal ? esc(pack.name || '') : $t('Покупка прошла');
  // «Блеск»: крутки в день — числом (25.11.2026: их стало 2, было «и крутка»)
  const sub = pack?.sub ? `${$t('{0} искр и {1} {2} каждый день', S.roster.sub.dailyIskry, S.roster.sub.dailyStd, pl(S.roster.sub.dailyStd, 'крутка', 'крутки', 'круток'))}` : isPass ? $t('Премиум-награды сезона — в пропуске') : pack?.starter ? `${$t('{0} на выбор — в наградах{1}', packPick(pack),
    `${pack.ticketsVerse ? $t(', +{0} круток баннера', fmt(pack.ticketsVerse)) : ''}${pack.autoBattle ? $t(', автобой открыт') : ''}`)}`
    // «Дары Тейвата» (04.12.2026): тянки, вещь наугад и украшения — какая вещь выпала (по разнице вещей до и после покупки)
    : pack?.deal && pack.looks && pack.pick ? (drop ? $t('Выпала вещь: {0}. Тянки на выбор — в наградах, украшения — в окне «Профиль»', esc(itm.label(drop.kind, drop.q)))
      : $t('Тянки на выбор — в наградах, вещь — во вкладке «Вещи», украшения — в окне «Профиль»'))
    : pack?.deal && pack.looks ? $t('Украшения уже у тебя: надень их в окне «Профиль», эмодзи — во вкладке «Эмодзи»')
    // акция-конструктор: тянок могли не оставить, а могли оставить только их
    : pack?.deal && pack.parts && !pack.pick ? $t('Награды уже у тебя')
    : pack?.deal && pack.parts && pack.sel?.length === 1 ? $t('Тянки на выбор — в наградах')
    : pack?.deal ? $t('Тянки на выбор — в наградах, остальное — уже у тебя') : '';
  return fx.purchaseScene({ img: `/visuals/stars/${id}.webp?v=3`, title, sub, iskry, target: chip?.getBoundingClientRect() || null });
}
// Гильдии показываются, если сервер их умеет (roster.guild) и этому игроку они открыты: пока идёт закрытый тест
// (server/game/beta.js), у остальных me.features.guild === false — вкладки нет.
const guildOn = () => !!S.roster?.guild && S.me?.features?.guild !== false;

// ---------- карта ----------
const initials = (name) => name.split(/[\s-]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// big — карта крупно (карточка тянки, раскрытие, одиночная крутка, баннер): полный арт; иначе уменьшенная копия
// (400 px, в 4 раза легче — десятка и коллекция грузятся быстрее и меньше занимают памяти телефона)
const artSrc = (c, big) => (!big && c.art?.sm) || c.art?.img;
function mediaHtml(c, anim, big) {
  const v = S.VERSES[c.verse];
  const art = c.art;
  if (art?.anim && anim) return `<div class="media"><video src="${art.anim}" ${art.img ? `poster="${art.img}"` : ''} autoplay muted loop playsinline></video></div>`;
  if (art?.img) return `<div class="media"><img src="${artSrc(c, big)}" loading="lazy" alt=""></div>`;
  return `<div class="ph" style="--vc:${v.color}"><span>${esc(initials(c.name))}</span></div>`;
}

// Не собранная карта в коллекции — «в стекле», как осколки в Clash Royale: карта под тёмным стеклом, разбитым лучами
// от одной точки на столько кусков, сколько осколков нужно для открытия (Common 1 … Mythic 6). Собранные куски —
// прозрачное стекло с бликом и светящимися краями цвета редкости, недостающие — тёмные. Снизу — значок осколка,
// полоска по кускам и «2/4». Стекло — фоном из SVG, сгенерированного один раз на «редкость × сколько собрано»
// (glassCss): браузер растеризует такую картинку один раз на размер, а встроенный SVG рисовал бы на каждой карте.
const GW = 200, GH = 300, GT = 2 * (GW + GH);
const GLASS_CORNERS = [[0, 0, 0], [GW, GW, 0], [GW + GH, GW, GH], [2 * GW + GH, 0, GH]];
const glassT = (x, y) => (y <= 0.01 ? x : x >= GW - 0.01 ? GW + y : y >= GH - 0.01 ? GW + GH + (GW - x) : 2 * GW + GH + (GH - y));
function glassRay(P, a) { // где луч из точки удара выходит на край карты
  const dx = Math.cos(a), dy = Math.sin(a);
  let best = Infinity, hit = null;
  const tryT = (t) => {
    if (!(t > 0 && t < best)) return;
    const x = P.x + dx * t, y = P.y + dy * t;
    if (x < -0.01 || x > GW + 0.01 || y < -0.01 || y > GH + 0.01) return;
    best = t; hit = { x: Math.min(GW, Math.max(0, x)), y: Math.min(GH, Math.max(0, y)) };
  };
  if (dx) { tryT(-P.x / dx); tryT((GW - P.x) / dx); }
  if (dy) { tryT(-P.y / dy); tryT((GH - P.y) / dy); }
  return hit;
}
// Куски стекла: лучи из точки удара (свои для каждого числа кусков, всегда одни и те же), по часовой стрелке
function glassPieces(n) {
  let seed = n * 7919 + 13;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const P = { x: 90 + rnd() * 20, y: 120 + rnd() * 36 };
  if (n <= 1) return { P, pieces: [[[0, 0], [GW, 0], [GW, GH], [0, GH]]] };
  const step = (Math.PI * 2) / n, start = -Math.PI / 2 - step * 0.35 + rnd() * 0.3;
  const hits = Array.from({ length: n }, (_, k) => glassRay(P, start + k * step + (rnd() - 0.5) * step * 0.4));
  const pieces = hits.map((E0, k) => {
    const E1 = hits[(k + 1) % n], t0 = glassT(E0.x, E0.y), t1 = glassT(E1.x, E1.y);
    const corners = GLASS_CORNERS.filter(([t]) => ((t - t0 + GT) % GT) > 0 && ((t - t0 + GT) % GT) < ((t1 - t0 + GT) % GT))
      .sort(([a], [b]) => ((a - t0 + GT) % GT) - ((b - t0 + GT) % GT)).map(([, x, y]) => [x, y]);
    return [[P.x, P.y], [E0.x, E0.y], ...corners, [E1.x, E1.y]];
  });
  return { P, pieces };
}
function glassSvg(n, s, color) {
  const { P, pieces } = glassPieces(n);
  const pts = (poly) => poly.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dark = pieces.map((poly, k) => (k < s ? '' : `<polygon points="${pts(poly)}" fill="#1c102e" stroke="#fff" stroke-opacity=".16" stroke-width="1.3" stroke-linejoin="round"/>`)).join('');
  const glass = pieces.map((poly, k) => {
    if (k >= s) return '';
    const p = pts(poly);
    // блик: светлая черта вдоль края-луча, чуть внутри куска (как отражение на стекле)
    const [, E] = poly, cx = poly.reduce((a, [x]) => a + x, 0) / poly.length, cy = poly.reduce((a, [, y]) => a + y, 0) / poly.length;
    const lerp = (t) => [P.x + (E[0] - P.x) * t, P.y + (E[1] - P.y) * t];
    const [ax, ay] = lerp(0.22), [bx, by] = lerp(0.62);
    const ox = (cx - (ax + bx) / 2) * 0.16, oy = (cy - (ay + by) / 2) * 0.16;
    // запасной вид на первые доли секунды, пока готовится растр (glassCanvas): без размытия, но так же мягко
    return `<polygon points="${p}" fill="url(#gl)"/>`
      + `<polygon points="${p}" fill="none" stroke="${color}" stroke-opacity=".22" stroke-width="7" stroke-linejoin="round"/>`
      + `<polygon points="${p}" fill="none" stroke="${color}" stroke-opacity=".45" stroke-width="2.6" stroke-linejoin="round"/>`
      + `<polygon points="${p}" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="1" stroke-linejoin="round"/>`
      + `<line x1="${(ax + ox).toFixed(1)}" y1="${(ay + oy).toFixed(1)}" x2="${(bx + ox).toFixed(1)}" y2="${(by + oy).toFixed(1)}" stroke="#fff" stroke-opacity=".38" stroke-width="2" stroke-linecap="round"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${GW} ${GH}" preserveAspectRatio="none"><defs><linearGradient id="gl" x1="0" y1="0" x2="1" y2="1">`
    + '<stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".42" stop-color="#fff" stop-opacity=".05"/><stop offset=".66" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>'
    + `</linearGradient></defs>${dark}${glass}</svg>`;
}
// То же стекло — растром в canvas: SVG фоном браузер растеризует на главном потоке при отрисовке каждой карты
// (как было с рамками карт, CLAUDE.md), картинка — один раз. 300×450 — чуть меньше карты коллекции на телефоне.
function glassCanvas(n, s, color) {
  const W = 300, H = 450, k = W / GW;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.scale(k, k);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const { P, pieces } = glassPieces(n);
  const path = (poly) => { const p = new Path2D(); poly.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
  // недостающие куски — непрозрачное тёмное стекло: арта под ними не видно совсем
  const dark = g.createLinearGradient(0, 0, GW, GH);
  dark.addColorStop(0, '#271541'); dark.addColorStop(0.55, '#1a0f2c'); dark.addColorStop(1, '#120a1f');
  pieces.forEach((poly, i) => {
    if (i < s) return;
    const p = path(poly);
    g.fillStyle = dark; g.fill(p);
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.3; g.stroke(p);
  });
  pieces.forEach((poly, i) => {
    if (i >= s) return;
    const p = path(poly);
    const xs = poly.map(([x]) => x), ys = poly.map(([, y]) => y);
    const gr = g.createLinearGradient(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(0.42, 'rgba(255,255,255,.05)'); gr.addColorStop(0.66, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fill(p);
    // край — мягкий свет, а не неон: размытая подсветка цвета редкости (тень холста, рисуется один раз) и тонкая
    // полупрозрачная светлая кромка поверх
    g.save(); g.shadowColor = color; g.shadowBlur = 18; g.globalAlpha = 0.5; g.strokeStyle = color; g.lineWidth = 2.6; g.stroke(p); g.restore();
    g.save(); g.shadowColor = color; g.shadowBlur = 7; g.globalAlpha = 0.42; g.strokeStyle = '#fff'; g.lineWidth = 1; g.stroke(p); g.restore();
    const [, E] = poly, cx = xs.reduce((a, x) => a + x, 0) / xs.length, cy = ys.reduce((a, y) => a + y, 0) / ys.length;
    const lerp = (t) => [P.x + (E[0] - P.x) * t, P.y + (E[1] - P.y) * t];
    const [ax, ay] = lerp(0.22), [bx, by] = lerp(0.62);
    const ox = (cx - (ax + bx) / 2) * 0.16, oy = (cy - (ay + by) / 2) * 0.16;
    g.save(); g.shadowColor = '#fff'; g.shadowBlur = 5; g.strokeStyle = 'rgba(255,255,255,.38)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(ax + ox, ay + oy); g.lineTo(bx + ox, by + oy); g.stroke(); g.restore();
  });
  return c;
}
let glassCssDone = false;
function glassCss() {
  if (glassCssDone || !S.roster) return;
  glassCssDone = true;
  const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  const glass = [], icons = [];
  for (const [r, info] of Object.entries(S.roster.rarity)) {
    const n = Math.max(1, info.unlock || 1), color = fx.RARITY_COLOR[r] || '#c79bff';
    for (let s = 0; s < n; s++) glass.push({ r, n, s, color, url: svgUrl(glassSvg(n, s, color)) });
    // значок осколка в полоске под картой — картинка набора visuals/icons (16.11.2026), для неизвестной редкости — прежний SVG
    icons.push(`.shard-row .sr-ic.r-${r} { background-image: ${SHARD_OF[color] ? `url("/visuals/icons/shard-${r}.webp?v=2")` : svgUrl(ICON.shardSvg(color).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}; background-size: contain; background-repeat: no-repeat; background-position: center; }`);
  }
  const css = document.createElement('style');
  const write = () => { css.textContent = [...glass.map((x) => `.card .sg.r-${x.r}.s-${x.s} { background-image: ${x.url}; }`), ...icons].join('\n'); };
  write();
  document.head.append(css);
  // сразу — SVG (видно с первого кадра), как только растр готов — он (toBlob не на главном потоке).
  // Холсты рисуются по одному в свободное время браузера, а не все разом: одним куском это была задача ~0,17 с
  // через 2,5 с после входа (рывок на «среднем телефоне», замер 08.11.2026).
  let left = glass.length, i = 0;
  const later = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 32));
  const step = () => { // один холст за раз — задача ~15–20 мс на «среднем телефоне»
    if (fx.sceneOn()) { setTimeout(() => later(step), 500); return; } // идёт полноэкранная сцена — после неё (как спрайты боя)
    const x = glass[i++];
    glassCanvas(x.n, x.s, x.color).toBlob((b) => {
      if (b) x.url = `url("${URL.createObjectURL(b)}")`;
      if (--left === 0) write();
    });
    if (i < glass.length) later(step);
  };
  later(step);
}
// Полоска под не собранной картой: значок осколка её редкости, куски (собранные светятся) и «2/4»
const shardRow = (r, s, n) => `<div class="shard-row"><i class="sr-ic r-${r}"></i><span class="sr-bar">${Array.from({ length: n }, (_, k) => `<i class="${k < s ? 'on' : ''}"></i>`).join('')}</span><b>${s}/${n}</b></div>`;

// Мелкие карты (коллекция, команда, десятка, бой): звёзды — картинкой-фоном, а не встроенным SVG.
// Картинку браузер растеризует один раз на размер и переиспользует, а встроенный SVG (у звезды три контура) рисует
// на каждой карте заново: прокрутка коллекции на среднем телефоне давала 3–9 задач по 50–70 мс, по одной на раздел,
// без SVG — ни одной. Крупная карта (карточка тянки, «Новая звезда») — со встроенными: там звёзды анимируются по одной.
// Монеты стиля и роли, табличка числа, камень редкости и значок верса — картинки-фоны на всех размерах (с 25.11.2026).
let lightIconsCss = false;
function lightIcons() {
  if (lightIconsCss) return;
  lightIconsCss = true;
  const url = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}")`;
  const star = (fill) => url(ICON.star.replace('<svg ', `<svg fill="${fill}" `));
  const css = document.createElement('style');
  const red = url(`<svg viewBox="-1 -1 26 26"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">${RB_STOPS}</linearGradient></defs><path fill="none" stroke="#ff9aa5" stroke-width="3.4" stroke-linejoin="round" d="${STAR_PATH}"/><path fill="url(#g)" stroke="#160b2a" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke" d="${STAR_PATH}"/><path fill="#fff" fill-opacity=".45" d="M12 2L9 8.9 1.5 9.6 12 13z"/></svg>`);
  // монеты стиля и роли с 25.11.2026 — картинки набора, правила в skin.css (блок «Лицо карты»), здесь только звёзды
  css.textContent = `.card .stars.lt i { background-image: ${star('#FFC53D')}; }\n.card .stars.lt.full i { background-image: ${star('#ffe08a')}; }\n.card .stars.lt i.r { background-image: ${red}; }\n`;
  document.head.append(css);
}

function cardHtml(id, o = {}) {
  const c = S.CARDS[id];
  if (!c) return '<div class="slot-empty">?</div>';
  const v = S.VERSES[c.verse];
  const own = o.unit ? null : S.me?.cards[id];
  const unlocked = !!(o.unit || o.preview || own?.unlocked);
  const beauty = o.unit ? o.unit.beauty : own?.unlocked ? own.stats.beauty : c.base.beauty;
  const stars = o.unit ? o.unit.stars : own?.unlocked ? own.stars : 0;
  const need = S.roster.rarity[c.rarity].unlock;
  const shards = Math.min(need, own?.shards || 0);
  // не собранная карта в коллекции — «в стекле» с полоской осколков снизу; в остальных местах — подпись с полоской
  const glass = o.album && !unlocked;
  if (glass) glassCss();
  const lock = !unlocked && !glass ? `<div class="lock">${$t('{0}/{1} осколков', shards, need)}<div class="bar"><i style="width:${shards / need * 100}%"></i></div></div>` : '';
  const rarity = rIdx(c.rarity);
  const light = !(o.detail || o.big || o.anim);
  if (light) lightIcons();
  // наряд (14.12.2026, server/game/skins.js): у бойца — его, у своей открытой тянки — надетый; в крутках и выпадении — обычный арт
  // (o.noSkin). Арт наряда — visuals/skins (SKINS в cosmetics.js), живого ролика у нарядов нет
  // o.skin — показать этот наряд (полка и примерка в магазине, public/skins.js); чужая карта (o.alt) — без моего наряда
  const skinId = o.noSkin ? null : o.skin !== undefined ? o.skin : o.unit ? o.unit.skin : o.alt === undefined && own?.unlocked ? own.skin : null;
  const skin = skinId && Object.hasOwn(SKINS, skinId) && SKINS[skinId].card === id ? SKINS[skinId] : null;
  const mirror = glass && [...id].reduce((h, ch) => h + ch.charCodeAt(0), 0) % 2 ? ' m' : ''; // половина карт — отражённый узор трещин
  // длинное слово в имени («Основательница», 14 букв) на маленькой карте не обрезается, а ужимается под её ширину
  // (skin.css, .foot.nl: кегль не больше, чем помещается --nl букв); у коротких имён ничего не меняется
  const nl = Math.max(...c.name.split(/[\s-]+/).map((w) => w.length)); // по дефису имя переносится само («Девушка-комар»)
  // Открытая карта в коллекции — тонкая полоска осколков до следующей звезды под именем (16.11.2026, разбор коллекции:
  // не было видно, кого можно поднять); хватает (у красно-чёрной — и эссенции) — полоска золотая и стрелка вверх.
  // Без надписей и наклеек: «★ готова» в итоге круток хозяин игры убрал
  const spNeed = !!(o.album && unlocked && own?.starNeed);
  const spOk = spNeed && own.shards >= own.starNeed && (!own.essNeed || (S.me.essence || 0) >= own.essNeed);
  const sp = spNeed ? `<i class="sp${spOk ? ' ok' : ''}" style="--p:${Math.min(1, own.shards / own.starNeed).toFixed(3)}" aria-hidden="true"><i></i></i>${spOk ? `<i class="sp-up" role="img" aria-label="${$t('Хватает на новую звезду')}"></i>` : ''}` : '';
  // Лицо карты (25.11.2026, хозяин игры выбрал на снимках): число Красоты — на табличке с крылышками цвета редкости (.bt),
  // стиль и роль — монеты стопкой справа (.st, .rl), редкость — камень и слово (.rt), под именем — значок и название
  // верса. Шрифты — прежние («шрифт давай оставим как был везде»). Картинки — visuals/cardface и visuals/icons, правила —
  // блок CARDFACE25 в конце skin.css
  // glow — своё свечение вместо свечения редкости (новогодняя Основательница — голубое, roster.js glow: 'ice')
  return `<div class="card r-${c.rarity}${c.glow ? ` glow-${esc(c.glow)}` : ''}${skin ? ' skinned' : ''}${unlocked ? '' : ' locked'}${glass ? ' shard-card' : ''}${spNeed ? ' has-sp' : ''}" data-cid="${id}">
    ${mediaHtml(skin ? { ...c, art: { img: skin.img, sm: skin.sm, anim: null } } : o.unit && o.unit.alt !== undefined ? { ...c, art: artOf(c, o.unit.alt) } : o.alt !== undefined ? { ...c, art: artOf(c, o.alt) } : c, o.anim && (!fx.lite || o.detail), o.big || o.anim || o.detail)}<div class="shade"></div>
    ${glass ? `<i class="sg r-${c.rarity} s-${shards}${mirror}" aria-hidden="true"></i>` : ''}<i class="frame" aria-hidden="true"></i>
    ${glass ? shardRow(c.rarity, shards, need) : ''}
    ${unlocked && rarity <= 2 ? '<i class="edge"></i>' : ''}
    ${unlocked && (o.album || rarity <= 3) ? `<i class="aura" aria-hidden="true">${!o.album && !o.mini && rarity <= 1 ? '<b></b><b></b><b></b><b></b>' : ''}</i>` : ''}
    <div class="bt">${!light && unlocked && rarity <= 2 ? '<i class="bt-ring" aria-hidden="true"></i>' : ''}${o.detail ? cardNumber(beauty) : beauty}</div>
    <div class="st"><i class="s-${c.style}"></i></div>
    ${ICON.role[c.role] ? `<div class="rl"><i class="r-${c.role}"></i></div>` : ''}
    ${o.captain ? `<div class="cap"><img src="/visuals/icons/crown-tiara.webp?v=1" alt="${$t('Капитан')}"></div>` : ''}
    ${lock}
    ${o.album && unlocked && tfReady(own) ? `<span class="tf-mark" aria-label="${$t('Можно преобразить')}">${ICON.starRed}</span>` : ''}
    ${o.fav ? `<span class="fav-mk" role="img" aria-label="${$t('Избранная')}">${ICON.heart}</span>` : ''}${sp}
    ${o.under || ''}<div class="foot${nl >= 10 ? ` nl" style="--nl:${nl}` : ''}"><div class="srow">${starsHtml(stars, light)}<div class="rt"><i class="rg" aria-hidden="true"></i><span>${S.roster.rarity[c.rarity].label}</span></div></div>
    <div class="nm">${esc(c.name)}${o.noVerse ? '' : `<small><i class="vi v-${VERSE_ICONS[c.verse] ? c.verse : 'special'}" aria-hidden="true"></i><span>${esc(v.short || v.name)}</span></small>`}</div></div>
  </div>`;
}

// Число, которое при изменении плавно пересчитывается (fx.countUps).
// Склонение по числу: pl(5, 'искра', 'искры', 'искр') → «искр»
const pl = i18nPlural; // склонение по числу; на английском — две формы (i18n.js, PLURALS)
const num = (k, v) => `<span class="num" data-k="${k}" data-v="${Math.round(v)}">${fmt(v)}</span>`;
const cardNumber = (value) => `<span class="card-number" data-value="${value}">${fmt(value)}</span>`;

// Рамки профиля: выдаёт сервер (за приглашение, 10 друзей, сезонный пропуск), показываются вокруг аватара. За что каждая — wf.frameLine.
const FRAMES = {
  friend: { name: $t('Дружеская') },
  anim: { name: $t('Неоновая') },
  // рамка за 20-й уровень премиума — своя у каждого сезона (SEASON_LOOKS в cosmetics.js, 26.11.2026): 1-й — «Сезонная»,
  // со 2-го — look-season-N
  ...Object.fromEntries(SEASON_LOOKS.map((s) => [s.frame, { name: $t(s.frameName) }])),
  guild: { name: $t('Гильдейская') },
  // рамки наборов акций (26.11.2026, LOOK_SETS в cosmetics.js; выдаёт набор акции — server/game/looks.js): promo — только из
  // набора, в «Можно получить» окна рамок их нет (после акции получить их негде)
  ...Object.fromEntries(Object.values(LOOK_SETS).map((l) => [l.frame, { name: $t(l.name), promo: true }])),
  // «Полночь» — 7-й огонь гирлянды новогоднего ивента (14.12.2026, server/config.js NEWYEAR.garland): только в ивент, как рамки акций
  'look-ny': { name: $t('Полночь'), promo: true },
  // LOOKS (cosmetics.js) берёт и сервер — тексты там русские, переводятся здесь
  ...Object.fromEntries(LOOKS.map((look) => [look.id, { ...look, name: $t(look.name) }])),
};
const frameCls = (f) => (f ? ` pf pf-${f}` : '');
// Анимация рамки (18.11.2026, хозяин игры: «сделай сам всем рамкам небольшую анимацию»): слой .ux-pf-fx внутри карты-аватара —
// блик по самой рамке (маска — её картинка) и три частицы её темы. [движение, частица (visuals/frames/fx/<частица>.svg), цвет]:
// fall — падают от верхних углов, rise — поднимаются от нижней ленты, twinkle — вспыхивают на ленте, drift — бабочки кружат и
// машут крыльями, pop — комиксовые звёзды хлопают, neon — по неоновым трубкам бегут два огонька навстречу, искры поднимаются. Только transform и opacity, в
// покое встают на паузу сами (fx.js setIdle), в .lite и при «меньше движения» слоя нет (блок FRAMES-FX в конце skin.css)
const FRAME_FX = {
  'look-island-rookie': ['twinkle', 'sparkle', '#ffc8e6'],
  'look-island-beach': ['rise', 'bubble', '#dffbff'],
  'look-island-neon': ['neon', 'sparkle', '#ff8cf0'],
  'look-island-sakura': ['fall', 'petal', '#ffc2dc'],
  'look-island-ice': ['fall', 'snow', '#eef9ff'],
  'look-island-oasis': ['twinkle', 'sparkle', '#fff7d6'],
  'look-island-sky': ['fall', 'feather', '#ffffff'],
  'look-island-olympus': ['twinkle', 'sparkle', '#ffffff'],
  // острова 9–13 (27.11.2026): угли Инферно, пузыри Атлантиды, золотые искры дракона, лиловые лепестки гортензий Зазеркалья, звёзды трона
  'look-island-inferno': ['rise', 'ember', '#ff8a4c'],
  'look-island-atlantis': ['rise', 'bubble', '#d8fbff'],
  'look-island-dragon': ['rise', 'ember', '#ffd36a'],
  'look-island-mirror': ['fall', 'petal', '#c9b8ff'],
  'look-island-throne': ['twinkle', 'star', '#fff3c4'],
  'look-verse-onepiece': ['twinkle', 'sparkle', '#fff4c9'],
  'look-verse-naruto': ['fall', 'leaf', '#ff9b45'],
  'look-verse-bleach': ['drift', 'butterfly', '#ece8ff'],
  'look-verse-jjk': ['rise', 'ember', '#b07cff'],
  'look-verse-kny': ['fall', 'petal', '#c8a2ff'],
  'look-verse-aot': ['fall', 'feather', '#f4f7ff'],
  'look-verse-csm': ['rise', 'ember', '#ff5440'],
  'look-verse-opm': ['pop', 'star', '#ffd43f'],
  'look-verse-ft': ['rise', 'ember', '#ff9435'],
  'look-verse-genshin': ['twinkle', 'sparkle', '#c8f2ff'], // «Семь стихий» (30.11.2026): мерцают голубые искры, как примогемы
  'look-champion-crown': ['twinkle', 'sparkle', '#fff6dc'],
  'look-champion-star': ['twinkle', 'sparkle', '#ffffff'],
  'look-champion-laurel': ['fall', 'leaf', '#a6d96f'],
  'friend': ['rise', 'heart', '#ff8fd2'],
  'anim': ['neon', 'sparkle', '#ff6ff0'],
  'season': ['twinkle', 'sparkle', '#fff3cf'],
  'look-season-2': ['fall', 'snow', '#eef9ff'],
  'guild': ['twinkle', 'sparkle', '#ffe39a'],
  'look-goth': ['drift', 'bat', '#ffa6d6'], // «Сладкая тьма» (26.11.2026): розовые летучие мышки
  'look-teyvat': ['fall', 'petal', '#ffb9d6'], // «Дары Тейвата» (04.12.2026): рамка Инадзумы — падают лепестки сакуры
  'look-ny': ['fall', 'snow', '#eef9ff'], // «Полночь» (новогодний ивент, 14.12.2026): падает снег
};
function frameFx(f) {
  const x = f && FRAME_FX[f];
  if (!x) return '';
  const p = '<i class="ux-pf-p"><i></i></i>';
  return `<i class="ux-pf-fx k-${x[0]}" style="--pk:url('/visuals/frames/fx/${x[1]}.svg?v=1');--pc:${x[2]}" aria-hidden="true"><i class="ux-pf-sh"></i>${p}${p}${p}</i>`;
}

// Ава игрока: фото из Telegram (сервер берёт его через бота, /avatar/<id>.jpg) или карта-аватар, если фото нет,
// оно скрыто или игрок выбрал карту. p — игрок из ответа сервера: { id, photo, avatar }. Фото не загрузилось —
// элемент с data-fb подменяется запасным вариантом (обработчик ошибок картинок ниже).
const photoSrc = (p) => (p?.photo && p.id ? `/avatar/${p.id}.jpg?v=${encodeURIComponent(p.photo)}` : null);
function playerAva(p) {
  const card = avatarHtml(p?.avatar, p?.avatarAlt);
  const src = photoSrc(p);
  return src ? `<img class="tg-ava" src="${src}" alt="" data-fb="${esc(card)}" style="width:100%;height:100%;object-fit:cover">` : card;
}
// крупно, на месте карты (профиль, карточка игрока): фото в рамке карты той же редкости, что карта-аватар
function playerAvaCard(p, opts) {
  const card = p?.avatar ? cardHtml(p.avatar, p.avatarAlt !== undefined ? { ...opts, alt: p.avatarAlt } : opts) : '<div class="slot-empty">?</div>';
  const src = photoSrc(p);
  if (!src) return card;
  return `<div class="card r-${S.CARDS[p.avatar]?.rarity || 'rare'} tg-card" data-fb="${esc(card)}"><div class="media"><img class="tg-ava" src="${src}" alt=""></div><i class="frame" aria-hidden="true"></i></div>`;
}
const myAva = () => ({ id: S.me?.id, avatar: S.me?.profile.avatar, photo: S.me?.profile.avaTg === false ? null : S.me?.photo });
document.addEventListener('error', (e) => {
  const t = e.target;
  // своя шапка гильдии не загрузилась (файл пропал на сервере) — вместо значка битой картинки нарисованный зал гильдии
  if (t?.tagName === 'IMG' && t.classList?.contains('ux-gm-art')) { t.parentElement?.classList.remove('own'); t.remove(); return; }
  // то же — в предпросмотре шапки в «Настройках гильдии» (у этой картинки своего класса нет)
  if (t?.tagName === 'IMG' && t.parentElement?.classList?.contains('ux-gm-artpv')) { t.parentElement.style.backgroundImage = 'url(/visuals/guild-hall.webp?v=1)'; t.remove(); return; }
  if (t?.tagName !== 'IMG' || !t.classList?.contains('tg-ava')) return;
  const host = t.closest('[data-fb]');
  if (host) host.outerHTML = host.dataset.fb;
}, true);

// alt — флаг владельца чужой карты-аватара (avatarAlt с сервера, unit.alt в бою); без него — как у меня (c.art)
function avatarHtml(id, alt) {
  const c0 = S.CARDS[id];
  if (!c0) return '';
  const c = alt === undefined ? c0 : { ...c0, art: artOf(c0, alt) };
  // кадр поднят к лицу: арт вертикальный, по центру в кружок попадала грудь. xs — кружок у боссов (168 px вместо 400)
  if (c.art?.img) return `<img src="${c.art.xs || artSrc(c)}" style="width:100%;height:100%;object-fit:cover;object-position:50% 8%">`;
  const v = S.VERSES[c.verse];
  return `<div style="width:100%;height:100%;display:grid;place-items:center;font-weight:800;font-size:13px;background:${v.color}">${esc(initials(c.name))}</div>`;
}

// ---------- каркас ----------
// Шкала опыта под ником в верхней полосе (18.11.2026, оценка полосы «как опытный дизайнер», хозяин игры выбрал «1 2 3 4 6»,
// п. 1): вместо титула — титул целиком помещался у 3 из 20 при 390 px и был мельче 12 px; его видят там, где смотрят другие
// (паспорт, карточка игрока, друзья). Опыт вырос с прошлой отрисовки (вернулись из боя) — заливка один раз доезжает от
// прежней (новый уровень — от нуля): только transform, в .lite и при «меньше движения» — сразу. Пустая шкала — с точкой (4%).
function topXp(m) {
  const p = Math.max(0, Math.min(1, m.xp / (m.xpNeed || 1)));
  const was = S.topXp;
  S.topXp = { lv: m.level, p };
  const from = !was ? null : was.lv < m.level ? 0 : was.lv === m.level && p > was.p + 0.002 ? was.p : null;
  const show = (x) => Math.max(0.04, x).toFixed(3);
  return `<div class="top-xp${from != null ? ' grow' : ''}" role="progressbar" aria-label="${$t('Опыт')}" aria-valuemin="0" aria-valuemax="${m.xpNeed}" aria-valuenow="${m.xp}" style="--p:${show(p)}${from != null ? `;--p0:${show(from)}` : ''}"><i></i></div>`;
}
// Вход на страницу (fx.enterPage) длится ~0,9 с. Страница, перерисованная за это время, — пришли данные (профиль — ссылка
// для друзей, магазин, гильдия, список друзей) или игрок что-то нажал, — продолжает тот же вход с того же места и в ту же
// сторону, а не начинает заново. 20.11.2026, хозяин игры: «когда вкладку профиля открываешь тряска идет»: профиль рисовался
// второй раз через ~50 мс после первого (loadRef), въезд справа обрывался рывком на 29 px, блоки гасли и всплывали снова.
// Страница — вкладка и её раздел (pageKey): смена раздела — новый вход, как раньше. ENTER — вход, который сейчас идёт.
let ENTER = null;
// Листание вкладок пальцем (блок «листание вкладок» ниже): соседние страницы, собранные заранее, и что сейчас едет
// html — разметка страницы на экране, who / wallet / shell — верха и меню (подпись без страницы); adopted — страница на экране
// пришла листанием (собрана заранее): тихая перерисовка меняет на ней отставшие тексты на месте (pvPatch), до первой сборки
// экрана render
const PV = { pages: new Map(), html: '', who: '', wallet: '', shell: '', ask: {}, timer: 0, drag: false, snap: null, queued: null, commit: false, adopted: false, moving: [], off: 0, w: 0, ti: 0, tn: 1, ind: null, indFrom: null, side: 1, down: false, touchAt: 0, look: '' };
const pageKey = () => `${S.tab}|${{ collection: S.colTab, gacha: S.gTab, profile: S.profTab, guild: S.gdTab }[S.tab] || ''}`;
// Тихая перерисовка — render(false, true): раз в 30 с на арене и в «Крутках» (таймеры, точки на вкладках) и после
// обновления места в лидерах. Если новая разметка та же, что на экране, экран заново не собирается (20.11.2026, замер
// нагрева): до этого каждые 30 с весь экран строился с нуля, хотя менялась только фаза дрейфа фона (--t, driftT) —
// около 0,13 с работы главного потока на арене и 0,4 с в «Крутках» при процессоре ×4, заново картинки, слои и все
// украшения с начала круга.
// Фазу дрейфа не сравниваем: прежний экран и так продолжает дрейф с того же места. Всё остальное — в счёт, и отметка
// меню о переходе с вкладки (класс moved): первая тихая перерисовка после перехода собирает экран, как раньше. Пока идёт
// вход на страницу (cont — продолжение входа, ENTER выше), экран собирается всегда, как раньше.
// Что-то поменялось — собираем, как раньше.
const DRIFT_T = /--t:-?[\d.]+/g;
let appKey = '', appTop = null;
// Шапка, страница и меню — по частям: render собирает из них экран, листание вкладок — подпись экрана (appKey) и меняет на месте
// то, что у новой вкладки другое (pvCommit)
// «Гильдия» — шестая вкладка (14.11.2026, docs/gildii.md); старый сервер без roster.guild или гильдии игроку пока
// закрыты (закрытый тест) — вкладок по-прежнему пять
const navTabs = () => [['arena', $t('Арена')], ['gacha', $t('Крутки')], ['collection', $t('Коллекция')], ...(guildOn() ? [['guild', $t('Гильдия')]] : []), ['shop', $t('Магазин')], ['profile', $t('Профиль')]];
const navDots = (m) => ({ arena: hasArenaNews(), gacha: now() >= m.freePullReadyAt || m.tickets.verse + m.tickets.std > 0, guild: gd.dot(), profile: p2.badgeCount() > 0,
  shop: !!m.shopGift }); // shop — подарок дня в Лавке ещё не забран (второй разбор магазина 17.11.2026, п. 2)
// ава, уровень, ник и опыт
const whoHtml = (m) => `
        <div class="ava${frameCls(m.profile.frame)}">${playerAva(myAva())}</div><b class="ux-lv" aria-label="${$t('Уровень {0}', m.level)}"><span>${m.level}</span></b>
        <div class="top-identity"><div class="nick ${m.profile.nickColor ? 'nick-color' : ''}">${esc(m.nick)}</div>
          <div class="top-meta">${topXp(m)}${!IN_TG ? `<button type="button" class="top-dev" data-a="devSwitch" aria-label="${$t('Тестовый игрок')}">DEV</button>` : ''}</div>
        </div>
      `;
// кошелёк в шапке: в «Крутках» — ещё билеты, почта — только если есть письма
const walletHtml = (m) => `
        ${S.tab === 'gacha' ? `<span class="top-tickets"><span class="chip tix v" title="${$t('Билеты баннера')}">${RW('ticket-verse')}${num('tv', m.tickets.verse)}</span><span class="chip tix s" title="${$t('Билеты стандартного пака')}">${RW('ticket-std')}${num('ts', m.tickets.std)}</span></span>` : ''}
        <button class="chip chip-iskry" data-a="goIskry" aria-label="${$t('Искры: {0}. Купить ещё', m.iskry)}">${ICON.spark}${num('iskry', m.iskry)}<i class="ux-plus" aria-hidden="true">+</i></button>
        <button type="button" class="top-chat" data-a="worldChat" aria-label="${$t('Общий чат')}">${CHAT_ICON}</button>
        ${S.tab !== 'gacha' || m.mail?.n ? `<button class="mail-b" data-a="mailOpen" aria-label="${$t('Почта')}">${MAIL_IC}${mailBadgeHtml(m)}</button>` : ''}      `;
const navHtml = (tabs, dots, animateNav, ti, from) => `<div class="nav ${animateNav}${tabs.length === 6 ? ' ux-nav6' : ''}" style="--to:${ti};--from:${from}"><i class="nav-ind"><b></b><b></b><b></b><b></b></i>${tabs.map(([k, t]) => `<button class="${S.tab === k ? 'on' : ''}" data-a="tab" data-t="${k}" ${S.tab === k ? 'aria-current="page"' : ''}><span class="nav-icon${dots[k] ? ' dot' : ''}">${NAV_ICONS[k] || TAB_ICONS[k]}</span>${t}</button>`).join('')}</div>`;
// Страницы лежат в .pages (листание вкладок: рядом с #content — собранные заранее соседние, pvMake); enterCls — класс входа
const appHtml = (who, wallet, enterCls, pageHtml, nav) => `
    <div class="top">
      <div class="who" data-a="tab" data-t="profile">${who}</div>
      <div class="wallet">${wallet}</div>
    </div>
    <div class="pages"><div class="content${enterCls}" id="content">${pageHtml}</div></div>
    ${nav}`;
function render(softEnter = false, quiet = false) {
  // палец листает вкладки или страницы ещё доезжают (PV.drag, PV.snap) — страницу не трогаем, перерисуем, когда встанут
  // (pvSnapEnd); нажатие на меню, окно и бой сначала ставят страницы на место (pvFinish)
  if (PV.drag || PV.snap || PV.moving.length) { PV.queued = { soft: softEnter || !!PV.queued?.soft, quiet: quiet && (PV.queued ? PV.queued.quiet : true) }; return; } // PV.moving без drag и snap — палец подхватил страницы посреди доезда
  fx.backdropFps(S.tab === 'collection' ? 15 : 30); // фон в коллекции почти весь под картами — реже, меньше нагрева
  if (!S.me) return;
  if (S.tab === 'guild' && !guildOn()) S.tab = 'arena'; // гильдии закрыли (закрытый тест) — вкладки больше нет
  applyArt();
  // общий вид сменился (арты 1 ↔ 2 — «Отключить 18+ арты», Преображение; «лёгкие эффекты») — страницы, собранные заранее,
  // собраны по-старому: показывать их нельзя даже на миг листания — прочь, соберутся заново
  const look = `${S.artSig}|${fx.lite ? 1 : 0}`;
  if (look !== PV.look) { PV.look = look; pvDrop(); }
  const prev = $('#content');
  if (prev) S.scroll[S.renderedTab] = prev.scrollTop;
  const m = S.me;
  const tabs = navTabs();
  const prevTab = S.renderedTab;
  const entering = prevTab !== S.tab;
  const key = pageKey(), cont = !entering && !!ENTER && ENTER.key === key && performance.now() - ENTER.t < 900;
  const animateNav = cont ? ENTER.nav : entering && prevTab ? 'moved' : softEnter && (S.tab === 'shop' || S.tab === 'profile') ? 'ready' : '';
  const ti = tabs.findIndex(([k]) => k === S.tab);
  const pi = Math.max(0, tabs.findIndex(([k]) => k === prevTab));
  const pageHtml = page();
  const who = whoHtml(m), wallet = walletHtml(m), nav = navHtml(tabs, navDots(m), animateNav, ti, cont ? ENTER.from : pi);
  const html = appHtml(who, wallet, cont ? ` enter${ENTER.dir > 0 ? ' dir-r' : ENTER.dir < 0 ? ' dir-l' : ''}` : '', pageHtml, nav);
  const sig = html.replace(DRIFT_T, ''), shell = (who + wallet + nav).replace(DRIFT_T, '');
  const app = $('#app');
  // на экране всё ещё то, что собрал прошлый render (экран ошибки входа пишет в #app сам), и разметка та же
  if (quiet && !entering && !softEnter && !cont && sig === appKey && appTop?.parentNode === app) { PV.html = pageHtml; dealBadgeSync(); worldChat.dotSync(); tut.refresh(); chanGate(); if (!PV.pages.size) pvSoon(); return; }
  // страница приехала листанием (PV.adopted), собрана заранее и отстала одними текстами («через N мин», свежий ответ магазина) —
  // они меняются на месте: новая сборка заново запустила бы на ней анимации появления
  if (quiet && PV.adopted && !entering && !softEnter && !cont && shell === PV.shell && appTop?.parentNode === app && pvPatch($('#content'), PV.html, pageHtml)) { appKey = sig; PV.html = pageHtml; dealBadgeSync(); worldChat.dotSync(); tut.refresh(); chanGate(); pvSoon(); return; }
  // страницы, собранные заранее, остаются (pvKeep): данные могли измениться — разметка сверится, когда экран успокоится (pvSoon)
  const oldHtml = PV.html;
  PV.html = pageHtml;
  if (!pvKeep(app, html, entering ? prevTab : null, oldHtml, !entering && !softEnter && !cont)) app.innerHTML = html;
  appKey = sig; appTop = app.firstElementChild; PV.who = who; PV.wallet = wallet; PV.shell = shell; PV.adopted = false;
  S.renderedTab = S.tab;
  hsRestore();
  dealBadgeSync(); // «+N» новой акции — не в разметке, а поверх неё (dealBadgeSync)
  worldChat.dotSync(); // точка на значке общего чата — тоже поверх разметки (world-chat.js)
  shopNavWatch(S.tab !== 'shop'); // магазин: какой раздел сейчас под рядом разделов
  const c = $('#content');
  if (c && c !== prev && S.scroll[S.tab]) c.scrollTop = S.scroll[S.tab]; // та же страница (pvKeep, same) — прокрутка и так на месте
  fx.countUps($('#app'));
  // классы входа у продолжения стоят прямо в разметке: иначе подсветка входа сбоку (#app:has(.enter.dir-r)::after) моргнула бы
  if (cont) fx.enterPage(c, ENTER.dir, performance.now() - ENTER.t, $('#app .nav'));
  else if (entering || softEnter) {
    const dir = prevTab ? Math.sign(ti - pi) : 0;
    fx.enterPage(c, dir);
    ENTER = fx.reduced ? null : { key, t: performance.now(), dir, nav: animateNav, from: pi };
  }
  if (entering && S.tab === 'gacha') fx.pullTenIn(c?.querySelector('.pull-b.ten')); // золотой блик и искры у «10 круток» — раз на вход
  // начала и концы анимаций появления — пачками (fx.alignEntry, 20.11.2026): вид тот же в каждый момент, кадров главного
  // потока меньше. В обучении — нет: оно ведёт подсветку по концам анимаций; подсказкам прежние концы досылает tut.poke
  if ((cont || entering || softEnter) && !tut.isActive()) fx.alignEntry($('#app'), tut.poke);
  fx.setBackdrop({ island: m.island?.index ?? 0 });
  document.querySelectorAll('#content .gacha-cover').forEach((el) => fx.parallax(el)); // остров за пальцем не едет (15.11.2026, fx.parallax)
  fx.liveLoops(); // ролики-петли поверх картинок: остров арены, обложки баннеров
  if (S.tab === 'arena' && m.island) { const sid = fx.islandScene(m.island.index).id; setTimeout(() => stageLoad(sid), 2500); } // сцена боя — заранее
  gd.afterRender(); // чат гильдии: лента со своей прокруткой и сверка с сервером (public/guild.js)
  kbSync(); // перерисовка убрала поле с курсором — меню, спрятанное под клавиатуру, возвращается
  tut.refresh();
  albumLive();
  chanGate();
  if ($('#overlay .sheet')) sheetUnder(); // страница собрана заново под открытым окном — обрезать и её
  pvSoon();
}

// Обязательная подписка на канал после обучения (сервер: game/channel.js, me.channel.need). Сначала тихо спрашиваем
// сервер — подписанный экрана не увидит; не подписан — экран поверх игры, закрыть его нельзя: «Открыть канал» и
// «Проверить подписку». Сервер не смог проверить подписку — пускает сам (ответ ok). В бою, под сценой, в обучении,
// при открытом окне и пока открывается набор экран не появляется — ждёт и пробует снова раз в 2 с. Вернулся в игру
// из канала — подписка проверяется сама.
let chanBusy = false;
let chanT = 0;
async function chanAsk(quiet) {
  if (chanBusy) return;
  chanBusy = true;
  const r = await api('channel/check', {}, quiet ? { silent: true } : {}).catch(() => null);
  chanBusy = false;
  if (!r) return;
  const gate = $('#chan-gate');
  if (r.ok) {
    if (S.me?.channel) S.me.channel.need = false;
    if (gate) { gate.remove(); if (!r.soft) toast($t('Спасибо за подписку')); render(); }
  } else if (!gate) chanShow();
  else if (!quiet) toast($t('Подписку не вижу. Подпишись и нажми ещё раз'), true);
}
function chanShow() {
  const el = document.createElement('div');
  el.id = 'chan-gate';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="panel cg-card">
    <img class="cg-art" src="/visuals/sm/mascot-thinking.webp?v=2" alt="" width="320" height="292">
    <h2>${$t('Подпишись на канал UWU')}</h2>
    <p>${$t('Там новости игры и новые тянки. Без подписки дальше не пройти.')}</p>
    <button class="btn primary ux-slash ux-hot" data-a="chanOpen"><span>${$t('Открыть канал')}</span></button>
    <button class="btn block" data-a="chanCheck"><span>${$t('Проверить подписку')}</span></button>
  </div>`;
  document.body.append(el);
}
function chanGate() {
  if (!S.me?.channel?.need || $('#chan-gate') || document.hidden) return;
  clearTimeout(chanT);
  if (S.battle || S.duelWait || S.duelIn || S.openingPack || tut.isBlocking?.() || $('#overlay .sheet') || fx.sceneOn()) { chanT = setTimeout(chanGate, 2000); return; }
  chanAsk(true);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if ($('#chan-gate')) chanAsk(true); else chanGate(); });

// Коллекция: украшения карт оживают только у карт на экране и когда прокрутка постояла 0,2 с (стили — конец theme.css,
// «.album-grid > :not(.live)»). Пока листают, украшения стоят у всех карт — и у проезжающих, и у тех, что остаются на
// экране: кадр прокрутки не пересчитывает их стили. До 11.11.2026 карты, оставшиеся на экране, продолжали анимироваться,
// и браузер пересчитывал стили каждой бегущей анимации на каждом кадре прокрутки, а за плитками следил
// IntersectionObserver на 135 целей (замер, процессор ×4, семь свайпов: пересчёт стилей 1 670 → 750 мс, один кадр
// страницы 4,1 → 2,8 мс). Теперь: страницу сдвинули больше чем на LIVE_SLOP — live снимается со всех плиток разом;
// через 0,2 с тишины плитки на экране находятся одним проходом по разделам (раздел за экраном пропускается целиком).
// Сдвиг меньше LIVE_SLOP (палец дрогнул, нажатие со смещением) украшений не трогает — иначе они гасли бы и начинались
// заново от каждого касания. В liveNow сначала все измерения, потом классы: чтение размеров после записи
// заставляет браузер пересчитывать стили заново на каждой плитке.
const LIVE_SLOP = 48;
const liveTiles = new Set();
let liveT = 0, liveTop = 0; // liveTop — где стояла прокрутка, когда плитки последний раз ожили
const liveOff = () => { for (const el of liveTiles) el.classList.remove('live'); liveTiles.clear(); };
function liveNow() {
  liveT = 0;
  if (S.tab !== 'collection') return;
  const h = innerHeight, on = new Set();
  for (const sec of document.querySelectorAll('#content .cv-sec')) {
    const b = sec.getBoundingClientRect();
    if (b.bottom <= 0 || b.top >= h) continue;
    for (const el of sec.querySelectorAll('.album-grid > div')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.bottom > 0 && r.top < h) on.add(el);
    }
  }
  liveTop = $('#content')?.scrollTop || 0;
  for (const el of liveTiles) if (!on.has(el)) { el.classList.remove('live'); liveTiles.delete(el); }
  for (const el of on) if (!liveTiles.has(el)) { el.classList.add('live'); liveTiles.add(el); }
}
const liveSoon = () => { clearTimeout(liveT); liveT = setTimeout(liveNow, 200); };
function albumLive() {
  liveOff();
  if (S.tab === 'collection') liveSoon(); else { clearTimeout(liveT); liveT = 0; }
}
// листают саму страницу (не ленту вбок внутри неё)
document.addEventListener('scroll', (e) => {
  if (S.tab !== 'collection' || e.target.id !== 'content') return;
  if (liveTiles.size && Math.abs(e.target.scrollTop - liveTop) > LIVE_SLOP) liveOff();
  liveSoon();
}, { passive: true, capture: true });
// окно сменило размер (игру развернули на весь экран, телефон повернули): на экране могли оказаться новые плитки —
// раньше их замечал IntersectionObserver
addEventListener('resize', () => { if (S.tab === 'collection') liveSoon(); });

function page() {
  switch (S.tab) {
    case 'arena': return arenaPage();
    case 'gacha': return gachaPage();
    case 'collection': return collectionPage();
    case 'guild': return gd.guildPage();
    case 'shop': return shopPage();
    case 'profile': return profilePage();
  }
  return '';
}

function hasArenaNews() {
  const m = S.me;
  return m.claims.length > 0 || m.login.canClaim || (m.season?.claimable > 0) || m.tasks.list.some((t) => t.progress >= t.goal && !t.claimed) || m.tasks.allReady ||
    m.newbie.some((n) => n.ready && !n.claimed) || !!m.daily.boxReady;
}

// ---------- Арена ----------
// Сверху вниз: остров (путь по островам, тема дня), «В бой» со счётчиком наград, сезон, сундук дня,
// команда строкой, одна панель «Награды дня» с вкладками (вход / задания / путь новичка).
// Значки кнопки «На сцену!» (16.11.2026, хозяин игры: «два декоративных клинка или эмблему арены слева, стрелку справа»):
// клинки — значок swords из набора visuals/icons (IC; прежние SVG заменены по «новые значки в нано банана про в нашем стиле
// строго»), стрелка — SVG в стиле значков ICON: контур тушью под заливкой, золото как у обводки кнопки.
const FB_GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5l7.5 7-7.5 7" fill="none" stroke="#160b2a" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.5 5l7.5 7-7.5 7" fill="none" stroke="#ffd27a" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Тема дня на арене (16.11.2026, разбор: «тема дня не помогает действовать» — чтобы узнать, есть ли у тебя дерзкие, надо было идти
// в команду): третьей строкой в плашке — сколько тянок этого стиля в команде; нет ни одной — красным «в команде нет — поставь».
// Плашка ведёт в команду; кого поставить, подскажет проводница (arenaTip)
// значок карты у пути по островам (разбор арены 16.11.2026, п. 4: путь открывает карту островов, но это не было видно)
const MAP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.6 9 4.5l6 2.1 5.5-2.1v12.9L15 19.5l-6-2.1-5.5 2.1z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 4.5v12.9M15 6.6v12.9" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';

// Название острова стоит слева от плашек кубков и места и внутри слова не переносится: слово от девяти букв заходило под
// плашку («Пустынный» — на 20 px, «Атлантида» — на 8, «Зазеркалье» — на 30; 26.11.2026, острова 10–13). Такое — чуть мельче
const nameFit = (name) => { const n = Math.max(...String(name).split(/[\s-]+/).map((w) => w.length)); return n >= 10 ? ' long' : n === 9 ? ' mid' : ''; };
function arenaPage() {
  const m = S.me;
  const isl = m.island;
  const next = isl.next;
  const prog = next ? Math.max(0, Math.min(1, (m.trophies - isl.from) / (next.from - isl.from))) : 1;
  const theme = m.theme;
  const scene = fx.islandScene(isl.index);
  const islands = S.roster.islands;
  const d = m.daily;
  // путь по островам: пройденные, текущий (заливка до следующего) и впереди. 16.11.2026 («давай шкалу пути остров оформим тоже
  // красивее текст понятнее чуть читаемее»): кружки островов, текущий крупный с золотым кольцом, следующий — с золотой каймой,
  // отрезок до него заливается золотом по кубкам; в тот же день номера в кружках заменены значками островов («цифры на пути
  // островов убери и поставь красивые значки каждого острова» — Nano Banana Pro, полоса visuals/islands/path-icons.webp, --i).
  // Строку «Следующий остров» с миниатюрой и «ещё N 🏆» над путём он тогда же убрал («уберем следующий остров картинку и надпись и
  // еще 370 тоже»): в плашке только путь, сколько осталось — в карте островов по нажатию
  // разбор арены 16.11.2026, п. 3: сколько до следующего острова — кольцом вокруг его значка (--pg, по кубкам), а не только
  // золотой полоской в 10 px; сам значок крупнее остальных впереди. Текста «ещё N» нет — его он убирал
  // островов больше девяти (26.11.2026, острова 10–13) — все значки в строку не помещаются: видно восемь вокруг текущего
  // (три пройденных, текущий, четыре впереди), у края — короткий отрезок «путь идёт дальше»; девять и меньше — все, как раньше
  const pathN = islands.length > 9 ? 8 : islands.length, pathFrom = Math.max(0, Math.min(isl.index - 3, islands.length - pathN)), pathTo = pathFrom + pathN;
  const path = (pathFrom > 0 ? '<i class="ip-more l"></i>' : '') + islands.map((x, i) => (i < pathFrom || i >= pathTo ? '' : `<i class="ip-node ${i < isl.index ? 'done' : i === isl.index ? 'cur' : i === isl.index + 1 ? 'next' : ''}" style="--i:${i}${i === isl.index + 1 ? `;--pg:${prog.toFixed(3)}` : ''}" title="${esc(x.name)}"></i>${i < pathTo - 1 ? `<i class="ip-link ${i < isl.index ? 'done' : i === isl.index ? 'cur' : ''}" style="--f:${i < isl.index ? 1 : i === isl.index ? prog.toFixed(3) : 0}"></i>` : ''}`)).join('') + (pathTo < islands.length ? '<i class="ip-more r"></i>' : '');
  // п. 1: тема дня — две строки и счётчик «сколько тянок её стиля в команде» точками со стрелкой: это кнопка в команду
  const thN = m.team.ids.filter((id) => S.CARDS[id]?.style === theme.style).length, thLen = m.team.ids.length;
  const thPct = Math.round((S.roster.battle?.themeBonus ?? 0.15) * 100);
  const thDots = Array.from({ length: thLen }, (_, k) => `<i class="${k < thN ? 'on' : ''}"></i>`).join('');
  // п. 5: «Продолжить бой» — ход и соперник идущего боя (me.battleInfo), «На сцену!» — сила команды; старый сервер — сила
  const bi = m.battleActive ? m.battleInfo : null;
  const fbSub = bi ? `${$t('ход {0} / {1}', bi.turn, bi.max)}${bi.opp ? ` · ${$t('против {0}', `<b>${esc(bi.opp)}</b>`)}` : ''}` : $t('Сила команды {0}', `<b>${fmt(m.power)}</b>`);
  return `
    <div class="panel island" data-scene="${scene.id}" style="--scene-light:${scene.light};--t:${driftT()}">
      <div class="island-landscape" aria-hidden="true">
        <img src="/islands/${scene.id}.webp?v=${fx.islandV(scene.id)}" alt="" width="1280" height="720" fetchpriority="high" decoding="async"${fx.LOOP_ISLANDS.has(scene.id) ? ` data-loop="/islands/${scene.id}.mp4?v=5" data-loop-class="isl-video"` : ''}>
        <div class="isl-rays"></div><div class="isl-fog"></div>
        <div class="island-motes">${motes(14)}</div><div class="isl-sweep"></div>
      </div>
      <div class="ux-hero-head">
        <div class="ux-hero-l">
          <div class="island-index">${$t('Остров {0} из {1}', isl.index + 1, islands.length)}</div>
          <div class="name${nameFit(isl.name)}">${esc(isl.name)}</div>
          <button class="theme-chip tc2 st-${theme.style}" data-a="tab" data-t="collection" data-col="team" aria-label="${$t('Тема дня «{0}»: в команде {1} из {2}', esc(theme.name), thN, thLen)}"><i>${IC(`style-${theme.style}`)}</i><span><b>${esc(theme.name)}<span class="tc-dots${thN ? '' : ' none'}" aria-hidden="true">${thDots}</span></b>${$t('{0} +{1}% Шарма', `<em>${esc(STYLE_DAT[theme.style] || S.roster.styles[theme.style].label)}</em>`, thPct)}</span><i class="tc-go" aria-hidden="true">${ABL_CHEV}</i></button>
          ${isl.bonus ? `<em class="isl-bonus">${$t('+{0}% искр', Math.round(isl.bonus * 100))}</em>` : ''}
        </div>
        <div class="ux-hero-r">
          ${p2.rankPill(`${IC('trophy')}${num('trophies', m.trophies)}`)}
        </div>
      </div>
      <div class="ux-hero-foot">
        <button class="isl-map" data-a="islandMap" aria-label="${road.on() ? $t('Путь наград') : $t('Карта островов')}">${road.on() ? `${IC('trophy')}<span>${$t('Путь')}</span>` : `${MAP_SVG}<span>${$t('Карта')}</span>`}${road.badge(!S.pv && !S.battle && !$('#overlay').innerHTML)}</button>
        <div class="isl-path" data-a="islandMap" role="button" aria-label="${$t('Карта островов')}">${path}</div>
      </div>
    </div>

    <div class="fight">
      <div class="fb-wrap"><i class="fb-glow" aria-hidden="true"></i><button class="btn primary big block fight-btn" data-a="${m.battleActive ? 'battleResume' : 'battleStart'}"><i class="fb-ic" aria-hidden="true">${IC('swords')}</i><span>${m.battleActive ? $t('Продолжить бой') : $t('На сцену!')}</span><small>${fbSub}</small><i class="fb-go" aria-hidden="true">${FB_GO}</i></button></div>
      ${rewardsTrack(m)}
    </div>

    ${m.claims.length ? `<div class="panel claim-banner" data-a="claims"><div class="grow"><b>${$t('Награда на выбор')}</b><div class="small muted">${$t('Выбери тянку: {0} шт.', m.claims.length)}</div></div><span class="btn primary">${$t('Выбрать')}</span></div>` : ''}

    ${(() => { // новогодний ивент (public/newyear.js): плитка — своим рядом над сеткой, иначе плитки сетки сдвигаются на одну и
      // «Команда» уходит вниз во всю ширину (правило .ux-tiles > .panel:last-child:nth-child(odd))
      const pl = ny?.plate(m) || '';
      return pl ? `<div class="ux-tiles ny-tiles">${pl}</div>` : '';
    })()}
    <div class="ux-tiles">
      ${abyss.on() ? abyss.plate(m) : trialsPlate(m)}
      ${p2.seasonPanel()}
      ${d.boxReady !== undefined ? dailyBox(m) : ''}
      <div class="panel team-row" data-a="tab" data-t="collection" data-col="team">
        <div class="tr-avas">${m.team.ids.map((id, i) => `<span class="tr-ava ${i > 2 ? 'bench' : ''} ${id === m.team.captain ? 'cap' : ''}" style="--rc:var(--r-${S.CARDS[id]?.rarity || 'common'})">${avatarHtml(id)}</span>`).join('')}</div>
        <div class="grow"><b>${$t('Команда')}</b><small>${S.CARDS[m.team.captain] ? $t('капитан {0}', esc(shortName(S.CARDS[m.team.captain].name))) : `${m.team.ids.length} ${pl(m.team.ids.length, 'тянка', 'тянки', 'тянок')}`}</small></div>
        <span class="btn">${$t('Изменить')}</span>
      </div>
    </div>

    ${arenaTip(m)}

    ${rewardsHub(m)}`;
}

// Награды за победы под «На сцену!» — одна панель с тремя наградами в ряд (16.11.2026, хозяин игры: «слишком много тонких полосок
// и мелких цифр. Я бы увеличил прогресс-бары до 6–8 px и объединил их визуально в единую панель с тремя наградами. Сейчас блок
// выглядит техническим, а не игровым»): серия побед, победы дня (искры и очки сезона), сундук подиума. У каждой — крупный значок,
// подпись, шкала 8 px и крупное число. Серия: с TROPHIES.streakFrom побед подряд каждая даёт +streakBonus трофеев — метка «+5 🏆»
// на значке; набрана — огонёк, шкала и метка золотые, вместо «2 / 3» — сколько подряд.
// (Прежде — строки со значком слева и тонкими полосками; ещё раньше серия была кружками последних боёв: «почему третий пустой а 4
// и 5 полные», «стало еще не понятнее сделай прям для детей», «может сделать шкалу стрика более понятной просто а текст убрать».)
function rewardsTrack(m) {
  const d = m.daily, T = S.roster.trophies || { streakFrom: 3, streakBonus: 5 };
  const st = m.stats?.streak || 0, hot = st >= T.streakFrom;
  const pct = (a, b) => `${Math.max(0, Math.min(1, b ? a / b : 0)) * 100}%`;
  const val = (a, b) => `<b class="rw3-v">${a}<small>/${b}</small></b>`;
  // Разбор арены 16.11.2026 (хозяин игры: «Все пункты»), пп. 6, 7, 9: «Победы дня» и «Сундук подиума» считали одни и те же победы
  // (сундук — каждые chestEvery побед с наградой, их chestsPerDay в день) — теперь одна дорожка «Победы с наградой» (то же имя, что
  // в Испытаниях) с сундуками на своих местах: открытые — галочкой, следующий — подсвечен; под ней — сколько до сундука. Панель —
  // серия и дорожка, обе одной высоты
  const per = d.winsPerDay || 0, every = d.chestEvery || 5;
  const nCh = per ? Math.min(d.chestsPerDay ?? 3, Math.floor(per / every)) : 0;
  const opened = Math.min(d.chests || 0, nCh);
  const chests = Array.from({ length: nCh }, (_, k) => `<i class="rw-ch${k < opened ? ' got' : k === opened ? ' next' : ''}" style="--x:${(((k + 1) * every) / per * 100).toFixed(2)}%">${k < opened ? CHECK_SVG2 : IC('chest-podium')}</i>`).join('');
  const left = Math.max(0, per - (d.winsRewarded || 0)), toChest = opened < nCh ? Math.max(1, every - (d.chestProgress || 0)) : 0;
  const sub = !left ? $t('на сегодня всё') : toChest ? $t('до сундука — {0} {1}', toChest, pl(toChest, 'победа', 'победы', 'побед')) : $t('ещё {0} с наградой', left);
  return `<div class="ux-fm rw3p rw2">
    <div class="rw3 streak${hot ? ' hot' : ''}" title="${$t('Серия побед')}"><span class="rw3-ic">${IC('flame')}<em class="rw3-prize">+${T.streakBonus}${ICON.trophy}</em></span>
      <span class="rw3-l">${$t('Серия побед')}</span><i class="rw3-bar"><i style="width:${pct(Math.min(st, T.streakFrom), T.streakFrom)}"></i></i>
      ${hot ? `<b class="rw3-v">${st}<small>${$t('подряд')}</small></b>` : val(st, T.streakFrom)}</div>
    <div class="rw3 wins" title="${$t('Сундуков сегодня: {0} из {1}', opened, nCh)} · ${$t('Сбрасываются в 00:00 МСК')}">
      <span class="rw3-h"><span class="rw3-ic">${RW('iskry')}</span><span class="rw3-l">${$t('Победы с наградой')}</span></span>
      <span class="rw-track"><i class="rw3-bar"><i style="width:${pct(d.winsRewarded || 0, per)}"></i></i>${chests}</span>
      <span class="rw3-f"><small class="rw3-sub">${sub}</small>${val(d.winsRewarded || 0, per)}</span></div>
  </div>`;
}

// Совет проводницы: раз в день один совет по ситуации, скрывается крестиком до завтра. 16.11.2026, разбор: совет не должен
// пересказывать то, что уже на экране («ещё 4 наградные победы» стояло рядом с «Победы дня 11/15»; сколько тянок темы в
// команде — теперь в плашке темы). Остались советы-действия по важности: кого поставить под тему дня, кого вот-вот откроешь
function arenaTip(m) {
  const day = new Date(nextMskMidnight()).toISOString().slice(0, 10);
  const key = `uwuTip:${m.id}:${day}`;
  try { if (localStorage.getItem(key)) return ''; } catch {}
  const tips = [];
  const theme = m.theme;
  const styleLbl = S.roster.styles[theme.style]?.label || '';
  const inTeam = m.team.ids.filter((id) => S.CARDS[id]?.style === theme.style).map((id) => S.CARDS[id].name);
  if (!inTeam.length) {
    const best = Object.entries(m.cards).filter(([id, e]) => e.unlocked && S.CARDS[id]?.style === theme.style && !m.team.ids.includes(id))
      .sort((a, b) => (b[1].stats?.beauty || 0) - (a[1].stats?.beauty || 0))[0];
    tips.push(best ? `${$t('Сегодня {0}: в команде нет ни одной {1} тянки. Поставь {2} — получит +15% Шарма.', esc(theme.name.toLowerCase()), esc(styleLbl.toLowerCase().replace(/ая$/, 'ой')), esc(S.CARDS[best[0]].name))}`
      : `${$t('Сегодня {0}: {1} тянки получают +15% Шарма. Таких у тебя пока нет — загляни в крутки.', esc(theme.name.toLowerCase()), esc(styleLbl.replace(/ая$/, 'ые')))}`);
  }
  const close = Object.entries(m.cards).map(([id, e]) => ({ id, e, c: S.CARDS[id] }))
    .filter(({ e, c }) => c && !c.special && !e.unlocked && e.shards > 0)
    .map((x) => ({ ...x, need: S.roster.rarity[x.c.rarity].unlock }))
    .filter((x) => x.need - x.e.shards <= Math.max(1, Math.floor(x.need / 3)))
    .sort((a, b) => rIdx(a.c.rarity) - rIdx(b.c.rarity))[0];
  if (close) tips.push(`${$t('У тебя {0} из {1} осколков {2}. Ещё {3} — и она откроется!', close.e.shards, close.need, esc(close.c.name), close.need - close.e.shards)}`);
  if (!tips.length) return '';
  const text = tips[0]; // по важности: сначала то, что прибавит в бою сегодня
  return `<div class="panel arena-tip"><img class="tip-ava" src="/visuals/icons/guide-avatar.webp?v=1" alt="" width="160" height="160"><p>${text}</p><button class="tip-x" data-a="tipHide" data-k="${esc(key)}" aria-label="${$t('Скрыть совет до завтра')}">${ICON.close}</button></div>`;
}

// Карта островов: все 8 по порядку. 16.11.2026 по его разбору листа («Текущий остров должен выделяться сильнее», «Будущие
// острова выглядят уже открытыми … три состояния», «Награды справа выглядят немного разрозненно», «Улучшить вводный текст»):
// пройденный — тише, с галочкой на картинке; текущий — золотая рамка, ровное золотое свечение (без пульса), метка «Текущий»
// на картинке и шкала трофеев до следующего острова; будущий — картинка в своих цветах (красивые острова манят дальше),
// замок на картинке и «нужно N 🏆». Награды за первое прибытие — плашки одной ширины: значок одного размера слева, число по
// правому краю; карта на выбор — плашка цвета редкости, одна Legendary или Mythic — крупная, в два этажа. Значки — из набора
// visuals/icons («поставь новые значки которые седня делали»): карта на выбор — как в «Пути новичка» (сундук Epic, золотой
// сундук Legendary, сердце Mythic), у подписи — подарок.
const IM_PICK = { epic: 'chest-epic', legendary: 'chest-legendary', mythic: 'mythic-heart' };
function islandMapHtml() {
  const m = S.me;
  const isl = m.island;
  const isls = S.roster.islands;
  // до какого острова награда за прибытие уже получена: она одна на аккаунт, сброс сезона её не возвращает (25.11.2026);
  // сервер без этого поля (старый) — отметок нет
  const got = m.islandGot ?? -1;
  const list = isls.map((x, i) => {
    const sc = fx.islandScene(i);
    const had = i <= got;
    const st = i < isl.index ? 'done' : i === isl.index ? 'cur' : 'soon';
    const first = x.firstReward ? rewardBadges(x.firstReward) : [];
    const pick = x.firstReward?.pick;
    // прибавка к искрам — фишкой в строке номера: третья строка остаётся одной (с ней «+10% искр» уезжал на четвёртую)
    const perk = x.bonus ? `<i class="im-perk">${$t('+{0}% искр', Math.round(x.bonus * 100))}</i>` : '';
    const noLoss = x.noLoss ? [$t('без потери трофеев')] : [];
    // третья строка — своя у каждого состояния: «пройден», шкала до следующего, «нужно N 🏆»
    const facts = st === 'soon' ? [`<em class="im-need">${$t('нужно {0} {1}', fmt(x.from), ICON.trophy)}</em>`, ...noLoss]
      : st === 'cur' ? noLoss : [$t('пройден')];
    const next = isls[i + 1];
    const p = next ? Math.max(0, Math.min(1, (m.trophies - x.from) / (next.from - x.from))) : 1;
    // сколько осталось, а не «2 100 / 2 500»: короче (на 360 px «из» распирало строку) и сразу ясно, что делать
    // последний остров — без шкалы: идти дальше некуда
    const prog = st !== 'cur' ? '' : next ? `<span class="im-prog" title="${fmt(m.trophies)} / ${fmt(next.from)}"><i class="im-bar"><i style="--p:${p.toFixed(3)}"></i></i><em>${$t('ещё {0} {1}', fmt(Math.max(0, next.from - m.trophies)), ICON.trophy)}</em></span>`
      : `<span class="im-prog"><em>${$t('вершина островов')}</em></span>`;
    const mark = st === 'cur' ? `<span class="im-tag">${$t('Текущий')}</span>` : `<span class="im-st ${st}">${st === 'done' ? CHECK_SVG : STEP_LOCK}</span>`;
    const hero = first.length === 1 && pick?.full && (pick.rarity === 'legendary' || pick.rarity === 'mythic');
    const rw = !first.length ? '' : `<div class="im-rw${hero ? ' hero' : ''}${had ? ' got' : ''}" title="${had ? $t('Награда получена') : $t('Награда за первое прибытие')}">${had && st !== 'done' ? `<i class="im-got">${CHECK_SVG}</i>` : ''}${first.map((b) => (b.rc
      ? `<span class="im-r rar r-${pick.rarity}" style="--rc:${b.rc}"><i>${pick.full && IM_PICK[pick.rarity] ? IC(IM_PICK[pick.rarity]) : b.ic}</i><b>${b.n}</b>${hero ? `<small>${b.t}</small>` : ''}</span>`
      : `<span class="im-r"><i>${b.ic}</i><b>${b.n}</b></span>`)).join('')}</div>`;
    return `<div class="im-row ${st}" style="--k:${i}">
      <span class="im-pic"><img src="/islands/sm/${sc.id}.webp?v=${fx.islandV(sc.id)}" alt="" width="384" height="216" loading="lazy" decoding="async">${mark}</span>
      <div class="im-info"><small>${$t('Остров {0}', i + 1)}${perk}</small><b>${esc(x.name)}</b>${facts.length ? `<span>${facts.join(' · ')}</span>` : ''}${prog}</div>
      ${rw}
    </div>`;
  }).join('');
  return `<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Острова')}</h2>
    <p class="im-lead">${$t('Побеждай на арене, собирай трофеи и открывай новые острова. Чем дальше — тем сильнее соперницы и ценнее награды!')}</p>
    <p class="im-note">${IC('gift')}${$t('Справа — награда за первое прибытие на остров. Выдаётся один раз')}</p>
    <div class="im-list">${list}</div>`;
}

// Сундук дня: картинка сундука, кольцо-таймер до нового; готов — сундук подпрыгивает и светится.
function dailyBox(m) {
  const d = m.daily;
  const left = nextMskMidnight() - now();
  const p = d.boxReady ? 1 : Math.max(0, Math.min(1, 1 - left / 86400000));
  // открытый сундук — коротко (16.11.2026, разбор: «три строки в маленькой плитке и реклама подписки внутри состояния»):
  // «✓ открыт», «новый через …» и отдельная бирка «×2 с „Блеском“» (без подписки)
  const sub = d.boxBonus ? $t('Подарок «Блеска»: искры или крутки') : d.boxReady ? $t('Бесплатно раз в сутки: искры или крутки')
    : `<span class="dbox-st">${CHECK_SVG}${$t('открыт')}</span><span>${$t('новый через {0}', left >= 3600e3 ? $t('{0} ч', Math.ceil(left / 3600e3)) : fmtLeft(left))}</span>${m.sub?.active ? '' : `<em class="dbox-x2">${$t('×2 с «Блеском»')}</em>`}`;
  return `<div class="panel dbox ${d.boxReady ? 'ready' : ''} ${d.boxBonus ? 'bonus' : ''}" ${d.boxReady ? 'data-a="boxOpen"' : ''}>
      <div class="dbox-chest" style="--p:${p.toFixed(3)}">
        <svg class="dbox-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="trk" cx="20" cy="20" r="18"/><circle class="val" cx="20" cy="20" r="18"/></svg>
        <span class="dbox-hop"><img src="/visuals/icons/${d.boxReady ? 'chest' : 'chest-open'}.webp?v=1" alt="" width="160" height="160" decoding="async"></span>
      </div>
      <div class="grow"><b>${d.boxBonus ? $t('Второй сундук') : $t('Сундук дня')}</b><div class="small muted${d.boxReady || d.boxBonus ? '' : ' dbox-sub'}">${sub}</div></div>
      <span class="btn ${d.boxReady ? 'primary' : ''}" ${d.boxReady ? '' : 'aria-disabled="true"'}>${d.boxReady ? $t('Открыть') : $t('Открыт')}</span>
    </div>`;
}

// Одна панель наград с вкладками: вход по дням, задания дня, путь новичка.
// Пока игрок сам не выбирал, открыта вкладка, где есть что забрать; выбранная вкладка запоминается,
// а награда в другой отмечается точкой. Выполненные задания свёрнуты в строку.
// Переключили вкладку внутри блока (Вход/Задания/Новичок, виды таблицы лидеров): всё, кроме кнопок вкладок, проявляется
// по очереди — как при смене нижних вкладок. С 20.11.2026 вбок не едет (pageIn2 в theme.css): --page-x ключи больше не берут.
function animIn(sel, dir = 0) {
  const el = typeof sel === 'string' ? $(sel) : sel;
  if (!el || fx.reduced) return;
  [...el.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 6)));
  el.style.setProperty('--page-x', `${dir * 9}px`);
  el.classList.remove('sub-in'); void el.offsetWidth; el.classList.add('sub-in');
  setTimeout(() => el.classList.remove('sub-in'), 900);
}
// направление по порядку кнопок: вкладка правее текущей — въезд справа
const tabDir = (attr, to) => { const ks = [...document.querySelectorAll(`[data-a="${attr}"]`)]; const from = ks.findIndex((b) => b.classList.contains('on')); const t = ks.findIndex((b) => (b.dataset.t ?? b.dataset.k) === to); return from < 0 || t < 0 ? 0 : Math.sign(t - from); };

// Путь новичка: дорожка по дням до последней награды, на ней вехи; под ней — награды карточками с картинками.
// 16.11.2026, разбор экрана: подпись награды — в две строки разного размера (редкость крупно, «на выбор» и добавка мельче:
// «Epic на выбор + 500 искр» было тесно), у Mythic 14-го дня — корона над карточкой, розовое свечение за наградой и двойная
// рамка («должен выглядеть заметно ценнее»), «Забрать» — насыщенная, с белым текстом и мягким пульсом, пока награда ждёт;
// дорожка заметнее, на ней отметки дней («между точками слишком много пустоты»), и в первый показ нового дня она доливается
// с прошлого раза (localStorage uwuNbDay).
// Подпись приходит с сервера одной строкой (у английского игрока — переведённой): «<редкость> на выбор + <добавка>».
const nbText = (t) => {
  const [main, ...rest] = String(t || '').split(/\s*\+\s*/);
  const m = main.match(/^(Common|Rare|Epic|Legendary|Mythic)\s+(.+)$/);
  return { name: m ? m[1] : main, sub: m ? m[2] : '', extra: rest.join(' + '), r: m ? m[1].toLowerCase() : '' };
};
function newbiePanel(m) {
  const list = m.newbie;
  const last = list[list.length - 1]?.day || 14;
  const d = Math.min(m.newbieDays, last);
  const pic = (t) => /Mythic/.test(t) ? IC('mythic-heart') : /Legendary/.test(t) ? IC('chest-legendary') : /Epic/.test(t) ? IC('chest-epic') : IC('chest');
  const rc = (t) => /Mythic/.test(t) ? 'var(--r-mythic)' : /Legendary/.test(t) ? 'var(--r-legendary)' : /Epic/.test(t) ? 'var(--r-epic)' : 'var(--r-rare)';
  // долив дорожки: с дня прошлого показа (впервые — с нуля) до нынешнего, один раз
  let seen = null;
  try { seen = localStorage.getItem('uwuNbDay'); if (!S.pv) localStorage.setItem('uwuNbDay', String(d)); } catch { /* без хранилища — без долива */ }
  const from = seen === null ? 0 : Math.min(Number(seen) || 0, d);
  const grow = d > 0 && from < d ? ` grow" style="--g0:${(from / d).toFixed(3)}` : '';
  return `<div class="panel nb2">
    <h3>${$t('Путь новичка')} <small>${$t('день {0} из {1}', m.newbieDays, last)}</small></h3>
    <div class="nb-road" style="--p:${(d / last).toFixed(3)};--n:${last}"><i class="nb-fill${grow}"></i>
      ${list.map((n) => `<span class="nb-pin ${n.claimed ? 'done' : n.ready ? 'ready' : ''}" style="--x:${(n.day / last).toFixed(3)}"><b>${n.day}</b></span>`).join('')}
      <span class="nb-me" style="--x:${(Math.max(d, 0.5) / last).toFixed(3)}">${$t('ты')}</span></div>
    <div class="nb-cards">${list.map((n, k) => {
      const tx = nbText(n.text), open = n.ready && !n.claimed;
      return `<div class="nb-c ${n.claimed ? 'done' : n.ready ? 'ready' : ''}${tx.r ? ` r-${tx.r}` : ''}" style="--rc:${rc(n.text)};--k:${k}">
      ${tx.r === 'mythic' ? IC('crown-mythic').replace('class="rw-img ic-img"', 'class="nb-crown"') : ''}
      <span class="nb-day">${$t('День {0}', n.day)}</span><i class="nb-ic">${pic(n.text)}</i>
      <b class="nb-r">${esc(tx.name)}</b>${tx.sub ? `<small class="nb-sub">${esc(tx.sub)}</small>` : ''}${tx.extra ? `<em class="nb-plus">+${esc(tx.extra)}</em>` : ''}
      <span class="nb-go">${open ? `<i aria-hidden="true"></i><button class="btn gold" data-a="newbieClaim" data-day="${n.day}">${$t('Забрать')}</button>`
        : n.claimed ? `<span class="nb-wait done">${CHECK_SVG2}${$t('получено')}</span>`
          : `<span class="nb-wait">${IC('clock')}${$t('через {0} {1}', n.day - m.newbieDays, pl(n.day - m.newbieDays, 'день', 'дня', 'дней'))}</span>`}</span></div>`;
    }).join('')}</div>
  </div>`;
}

function rewardsHub(m) {
  const T = m.tasks;
  const newbieLeft = m.newbie.filter((n) => !n.claimed);
  const ready = {
    login: m.login.canClaim,
    tasks: T.list.some((t) => t.progress >= t.goal && !t.claimed) || T.allReady,
    newbie: m.newbie.some((n) => n.ready && !n.claimed),
  };
  const tabs = [['login', $t('Вход')], ['tasks', $t('Задания')], ...(newbieLeft.length ? [['newbie', $t('Новичок')]] : [])];
  let cur = S.rwTab && ready[S.rwTab] !== undefined && tabs.some(([k]) => k === S.rwTab) ? S.rwTab : (tabs.find(([k]) => ready[k])?.[0] || 'tasks');
  const body = cur === 'login' ? loginPanel(m)
    : cur === 'newbie' ? newbiePanel(m)
    : T.allClaimed ? `<div class="panel rw-done"><i class="tk-chest">${IC('pouch')}</i><div class="grow"><b>${$t('Задания дня выполнены')}</b><small>${$t('Новые через {0}', fmtLeft(nextMskMidnight() - now()))}</small></div><span class="rw-ok">${CHECK_SVG}</span></div>`
    : tasksPanel(m);
  return `<div class="panel rw-hub" data-tut="tasks">
      <div class="rw-tabs" role="tablist">${tabs.map(([k, t]) => `<button role="tab" class="${k === cur ? 'on' : ''}" aria-selected="${k === cur}" data-a="rwTab" data-t="${k}">${t}${ready[k] && k !== cur ? '<i class="rw-dot"></i>' : ''}</button>`).join('')}</div>
      ${body}
    </div>`;
}

function rewardShort(r) {
  if (r.iskry) return `${r.iskry}<br>${$t('искр')}`;
  if (r.ticketsStd) return `${r.ticketsStd}<br>${$t('крутка')}`;
  if (r.ticketsVerse) return `${r.ticketsVerse}<br>${$t('круток')}`;
  if (r.pick) return `${S.roster.rarity[r.pick.rarity].label}<br>${$t('на выбор')}`;
  return '';
}

// ---------- Крутки ----------
function bannerCover(id, title, label, detail) {
  return `<div class="gacha-cover" data-banner="${esc(id)}" style="--t:${driftT()}">
    <span class="cover-art"><img src="/banners/${esc(id)}.webp?v=2" width="1280" height="720" alt="" decoding="async"${fx.LOOP_BANNERS.has(id) ? ` data-loop="/banners/${esc(id)}.mp4?v=2" data-loop-class="cover-video"` : ''}></span>
    <div class="cover-fx" aria-hidden="true">${motes(10)}<b></b></div>
    <div class="gacha-cover-copy">
      <span class="gacha-cover-label">${esc(label)}</span>
      <h3 class="hero-title">${esc(title)}</h3>
      ${detail ? `<small>${esc(detail)}</small>` : ''}
    </div>
  </div>`;
}

// Точки под баннером: ширина и место уже новые (класс on), а глазу — плавно из старых, одним transform (FLIP):
// сдвиг левого края и растяжение от него, 0,4 с, как прежний переход ширины. Переход ширины шёл на главном потоке,
// и в каждом его кадре браузер пересчитывал заодно все вечные анимации карт Mythic на вкладке.
function flipDots(dots, was) {
  dots.forEach((d, i) => {
    const a = was[i], b = d.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const dx = a.left - b.left, sx = a.width / b.width;
    if (Math.abs(dx) < 0.3 && Math.abs(sx - 1) < 0.01) return;
    d.animate([{ transform: `translateX(${dx}px) scaleX(${sx})` }, { transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.16, 1, .3, 1)' });
  });
}

// Смена карт баннера: видны две (слева и справа), каждые 4 с левая уходит, правая сдвигается влево, справа появляется следующая.
// Номер сдвига хранится в S, чтобы перерисовка вкладки не начинала круг заново.
function bannerRot() {
  clearInterval(S.bhTimer);
  const box = $('.bh-rot');
  if (!box) return;
  const cards = [...box.children];
  const n = cards.length;
  const dots = [...document.querySelectorAll('.bh-dots i')];
  let off = (S.bhOff || 0) % n;
  const pos = (i) => (((i - off) % n) + n) % n;
  const place = (flip) => {
    const was = flip && !fx.reduced ? dots.map((d) => d.getBoundingClientRect()) : null;
    cards.forEach((el, i) => { el.dataset.p = pos(i) < 2 ? pos(i) : 'w'; });
    dots.forEach((d, i) => d.classList.toggle('on', pos(i) < 2));
    if (was) flipDots(dots, was);
    cards.forEach((el) => { const t = el.firstElementChild; if (el.dataset.p !== 'w' && t && !t.dataset.tilt) { t.dataset.tilt = '1'; fx.tilt(t); } });
  };
  place();
  if (n <= 2) return;
  S.bhTimer = setInterval(() => {
    if (!document.body.contains(box)) return clearInterval(S.bhTimer);
    if (fx.isIdle() || fx.underSheet(box) || PV.drag || PV.snap) return; // в покое, под окном и пока листают вкладки баннер не листаем
    const leaving = cards.find((el, i) => pos(i) === 0);
    off = (off + 1) % n; S.bhOff = off;
    place(true);
    leaving.dataset.p = 'out';
    setTimeout(() => { leaving.style.transition = 'none'; leaving.dataset.p = 'w'; void leaving.offsetWidth; leaving.style.transition = ''; }, 750);
  }, 4000);
}

function gachaPage() {
  const m = S.me;
  const blist = bannersOf(m);
  const sel = bannerSel();
  const v = sel.verse;
  // обложки наборов грузим заранее, чтобы набор падал на экран уже с картинкой: выбранного баннера и стандартного
  // (пакет второго баннера — ~190 КБ — только когда его выберут)
  for (const src of [packCover('verse'), packCover('std')]) if (!preloaded.has(src)) { preloaded.add(src); new Image().src = src; }
  // наверху две карты: Mythic верса (их бывает несколько), не хватает — добираем Legendary
  const mythics = S.roster.cards.filter((c) => c.verse === v && c.rarity === 'mythic' && !c.special);
  const featured = [...mythics, ...S.roster.cards.filter((c) => c.verse === v && c.rarity === 'legendary')].slice(0, 2);
  const g = S.roster.gacha;
  const freeIn = m.freePullReadyAt - now();
  const tab = S.gTab === 'std' ? 'std' : 'verse';
  // кнопки круток: чем платим — картинкой билета или искр, всегда цена. Не хватает искр — кнопка приглушена, нажатие
  // открывает окно «Не хватает искр» (09.11.2026: раньше вместо цены было «не хватает ✨100» и «✨1 700» — при 100 искрах
  // это читалось как «крутка 100, десятка 1 700»)
  const pullBtns = (kind) => {
    const t = m.tickets[kind];
    const tic = RW(kind === 'verse' ? 'ticket-verse' : 'ticket-std');
    const one = t >= 1 ? `<span>${tic}1</span>` : `<span>${RWS(g.cost1)}${g.cost1}</span>`;
    // не хватает до десятки — крутки + доплата искрами за недостающие
    // недостающие в десятке — по цене десятки (topUp10; старый сервер — по цене одной)
    const extra = t >= 10 ? 0 : t > 0 ? (10 - t) * (g.topUp10 ?? g.cost1) : g.cost10;
    const ten = t >= 10 ? `<span>${tic}10</span>` : t > 0 ? `<span>${tic}${t} + ${RWS(extra)}${fmt(extra)}</span>` : `<span>${RWS(g.cost10)}${fmt(g.cost10)}</span>`;
    const poor1 = t < 1 && m.iskry < g.cost1, poor10 = t < 10 && m.iskry < extra;
    // «Выгоднее на 10%» (разбор 16.11.2026): крутка в десятке против одиночной — из цен сервера; десятка целиком за билеты — без наклейки
    const per = t >= 10 ? g.cost1 : t > 0 ? (g.topUp10 ?? g.cost1) : g.cost10 / 10;
    const save = Math.round((1 - per / g.cost1) * 100);
    return `<div class="pull-btns"><button class="pull-b ${poor1 ? 'poor' : ''}" data-a="pull" data-kind="${kind}" data-n="1"><b>${$t('1 крутка')}</b>${one}</button><button class="pull-b ten ${poor10 ? 'poor' : ''}" data-a="pull" data-kind="${kind}" data-n="10"><b>${$t('10 круток')}</b>${ten}</button>${save > 0 ? `<em class="pull-save">${$t('Выгоднее на {0}%', save)}</em>` : ''}<i class="pull-sp" aria-hidden="true"></i><i class="pull-sp" aria-hidden="true"></i><i class="pull-sp" aria-hidden="true"></i><i class="pull-sp" aria-hidden="true"></i></div>`;
  };
  // кого можно выбить на баннере. 16.11.2026, разбор: «самое желанное не выделено» — ярко горели уже собранные, а недостающие
  // были серыми. Теперь недостающие — в цвете, с кольцом осколков, впереди и от редких к частым (из начатых — ближе к открытию);
  // собранные — в конце, приглушены, с галочкой. Под сеткой — награда за всех: титул «Знаток верса» (сервер даёт его сам)
  const showcase = () => {
    const owns = (id) => (S.hold ? S.hold.owned.has(id) : !!m.cards[id]?.unlocked);
    const need = (c) => S.roster.rarity[c.rarity].unlock;
    const got = (c) => (owns(c.id) ? need(c) : Math.min(need(c), m.cards[c.id]?.shards || 0));
    const list = S.roster.cards.filter((c) => c.verse === v && !c.special)
      .sort((a, b) => owns(a.id) - owns(b.id) || rIdx(a.rarity) - rIdx(b.rarity) || got(b) / need(b) - got(a) / need(a));
    const have = list.filter((c) => owns(c.id)).length;
    const full = have === list.length, vname = esc(S.VERSES[v]?.name || sel.name);
    return `<div class="gs-head"><b>${$t('Кого можно выбить')}</b><small>${$t('собрано {0} / {1}', have, list.length)}</small></div>
      <div class="gs-list">${list.map((c, k) => {
        const own = owns(c.id), sh = got(c), n = need(c);
        const badge = own ? `<b class="gs-ok">${CHECK_SVG}</b>` : sh ? `<b class="gs-sh">${sh}/${n}</b>` : '';
        return `<div class="gs-c ${own ? 'have' : sh ? 'part' : 'want'}" style="--rc:var(--r-${c.rarity});--k:${k};--sp:${(sh / n).toFixed(3)}" data-a="card" data-id="${c.id}"><div class="gs-ava">${avatarHtml(c.id)}</div>${badge}<small>${esc(shortName(c.name))}</small></div>`;
      }).join('')}</div>
      <div class="gs-goal ${full ? 'done' : ''}"><i>${RW(full ? 'medal' : 'chest-3')}</i><span>${full ? $t('Все собраны — титул «Знаток {0}» твой', vname) : $t('Собери всех {0} — титул «Знаток {1}»', list.length, vname)}</span></div>`;
  };
  // Гарант дорожкой: заливка к Mythic и камень Mythic в конце; под ней — через сколько гарантированы Epic+ и Legendary.
  const pityTrack = (p) => {
    const M = g.pityMythic, L = g.pityLegendary, E = g.pityEpic;
    const left = M - p.m;
    const frac = Math.max(0, Math.min(1, p.m / M));
    const heat = frac >= 0.9 ? 'blaze' : frac >= 0.7 ? 'hot' : '';
    return `<div class="pity2 ${heat}" style="--p:${frac.toFixed(3)}">
      <div class="p2-cap"><span>${$t('Гарант Mythic')}</span><b>${$t('через {0} {1}', left, pl(left, 'крутку', 'крутки', 'круток'))}</b></div>
      <div class="p2-track"><i class="p2-fill"></i>
        <span class="p2-end" title="${$t('Гарант Mythic')}">${RW('mythic')}</span>
      </div>
      <div class="p2-sub"><span>${$t('Epic+ через')} <b>${E - p.e}</b></span><span>${$t('Legendary через')} <b>${L - p.l}</b></span></div>
    </div>
    <button class="g-odds" data-a="gachaRates"><i aria-hidden="true">%</i>${$t('Шансы и история круток')}<span aria-hidden="true">›</span></button>`;
  };
  // Стандартный пак (16.11.2026, разбор: «полэкрана пустоты» под кнопками): что внутри — все версы плитками с прогрессом
  // коллекции; нажатие ведёт в коллекцию, отобранную по этому версу
  const stdInside = () => {
    const vs = S.roster.verses.filter((x) => x.id !== 'special').map((x) => {
      const cs = S.roster.cards.filter((c) => c.verse === x.id && !c.special);
      return { ...x, all: cs.length, have: cs.filter((c) => m.cards[c.id]?.unlocked).length };
    }).filter((x) => x.all);
    const have = vs.reduce((s, x) => s + x.have, 0), all = vs.reduce((s, x) => s + x.all, 0);
    return `<div class="gs-head"><b>${$t('Что внутри')}</b><small>${$t('собрано {0} / {1}', have, all)}</small></div>
      <div class="gv-list">${vs.map((x, k) => `<button class="gv ${x.have === x.all ? 'full' : ''}" data-a="gVerseCol" data-v="${esc(x.id)}" style="--vc:${x.color};--p:${(x.have / x.all).toFixed(3)};--k:${k}">
        <img class="gv-art" src="/banners/${esc(x.id)}.webp?v=2" alt="" width="1280" height="720" loading="lazy" decoding="async"><i class="gv-ic" aria-hidden="true">${VICON(x.id)}</i>
        <b>${esc(x.short || x.name)}</b><small>${x.have}/${x.all}</small><i class="gv-bar" aria-hidden="true"></i></button>`).join('')}</div>`;
  };
  const left = sel.endsAt - now();
  // Выбор баннера — два «билета» над обложкой: арт верса, метка «новый» / «уходит», лица Mythic, название и сколько
  // осталось. Выбранный — в контуре цвета верса, второй притушен; новый выбор «печатается» (класс pop, один раз).
  // Арт билета — та же картинка, что у большой обложки: у выбранного она уже скачана, у второго будет в кэше к выбору.
  const gbPick = () => {
    if (blist.length < 2) return '';
    const pop = !S.pv && S.gbSwap; if (!S.pv) S.gbSwap = false;
    return `<div class="gb-pick" role="tablist" aria-label="${$t('Баннеры версов')}">${blist.map((b) => {
      const on = b.verse === v;
      const myth = S.roster.cards.filter((c) => c.verse === b.verse && c.rarity === 'mythic' && !c.special).slice(0, 3);
      // срок — один раз (разбор 16.11.2026: таймер стоял и тут, и на обложке): у выбранного он на обложке; у второго — под
      // названием, у уходящего красным при красной бирке «уходит» — лучший повод крутить сейчас
      const rest = fmtLeft(b.endsAt - now());
      return `<button role="tab" aria-selected="${on}" class="gb-opt ${on ? 'on' : ''} ${on && pop ? 'pop' : ''}" data-a="gBanner" data-v="${esc(b.verse)}" style="--vc:${S.VERSES[b.verse]?.color || '#c98bff'}">
        <img class="gb-art" src="/banners/${esc(b.verse)}.webp?v=2" alt="" width="1280" height="720" decoding="async">
        <span class="gb-tag ${b.isNew ? '' : 'end'}">${b.isNew ? $t('новый') : $t('уходит')}</span>
        ${myth.length ? `<span class="gb-ava" aria-hidden="true">${myth.map((c) => `<i>${avatarHtml(c.id).replace('<img ', '<img decoding="async" fetchpriority="low" ')}</i>`).join('')}</span>` : ''}
        <b>${esc(S.VERSES[b.verse]?.short || b.name)}</b>${on ? '' : `<small class="${b.isNew ? '' : 'end'}">${$t('ещё {0}', rest)}</small>`}
      </button>`;
    }).join('')}</div>`;
  };
  // крупно — первая Mythic, рядом вторая карта (ещё одна Mythic или Legendary); в подписи — все Mythic баннера
  const myth = featured[0]?.rarity === 'mythic' ? featured[0] : null;
  // карты наверху: все Mythic баннера по две, сменяются по кругу; если Mythic меньше двух — добираем Legendary.
  // Красота и звёзды — базовые карты, а не твои.
  const rot = mythics.length >= 2 ? mythics : featured;
  const mythRate = (S.roster.rarity.mythic.rate * 100).toLocaleString(locale());
  // в плашке Mythic — не общий «гарант 60», а сколько осталось тебе (разбор 16.11.2026: личная цифра толкает сильнее)
  const mythLeft = g.pityMythic - (S.hold?.pity || m.pity).verse.m;
  const verse = `
    <div class="panel g-panel" style="--vc:${S.VERSES[v]?.color || '#c98bff'}">
      ${bannerCover(v, sel.name, blist.length > 1 ? (sel.isNew ? $t('Новый баннер') : $t('Последняя неделя')) : $t('Баннер верса'), '')}
      <span class="g-timer ${left < 86400e3 ? 'urgent' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${$t('ещё {0}', fmtLeft(left))}</span>
      ${myth ? `<div class="bh-cap bh-cap2"><span class="bh-tag">${$t('{0}Mythic баннера', RW('mythic'))}</span><b>${esc(mythics.map((c) => c.name).join(', '))}</b><div class="bh-chips"><small>${$t('шанс')} <i>${mythRate}%</i></small><small>${$t('гарант через')} <i>${mythLeft}</i></small></div></div>` : ''}
      <div class="banner-hero bh2">
        <div class="bh-rot">${rot.map((c, i) => `<div class="bh-card" data-i="${i}" data-a="card" data-id="${c.id}"><div class="bh-tilt">${cardHtml(c.id, { anim: true, unit: { beauty: c.base.beauty, stars: 0 } })}</div></div>`).join('')}</div>
      </div>
      ${rot.length > 2 ? `<div class="bh-dots">${rot.map((c, i) => `<i data-i="${i}"></i>`).join('')}</div>` : ''}
      ${showcase()}
      ${pullBtns('verse')}
      ${pityTrack((S.hold?.pity || m.pity).verse)}
    </div>`;
  const freeTotal = (g.freePullHours || 8) * 3600e3;
  const freeP = freeIn <= 0 ? 1 : Math.max(0, Math.min(1, 1 - freeIn / freeTotal));
  const std = `
    <div class="panel g-panel" style="--vc:#c98bff">
      ${bannerCover('std', $t('Стандартный пак'), $t('Все версы'))}
      <button class="free-b ${freeIn <= 0 ? 'ready' : ''}" style="--p:${freeP.toFixed(3)}" data-a="freePull" ${freeIn <= 0 ? '' : 'disabled'}><i class="free-fill"></i><span>${freeIn <= 0 ? $t('Бесплатная крутка — забрать') : `${$t('Бесплатная через {0}', fmtLeft(freeIn))}`}</span></button>
      ${pullBtns('std')}
      ${pityTrack((S.hold?.pity || m.pity).std)}
      ${stdInside()}
    </div>`;
  // Mythic баннера наклоняется пальцем и гироскопом, как в карточке тянки
  if (tab === 'verse' && !S.pv) setTimeout(bannerRot, 0); // соседняя страница для листания (S.pv) — карусель пойдёт, когда её откроют
  return `
    <div class="g-tabs" role="tablist">
      <button role="tab" class="${tab === 'verse' ? 'on' : ''}" aria-selected="${tab === 'verse'}" data-a="gTab" data-t="verse">${blist.length > 1 ? $t('Баннеры') : esc(sel.name)}${m.tickets.verse ? `<i class="g-cnt">${m.tickets.verse}</i>` : ''}</button>
      <button role="tab" class="${tab === 'std' ? 'on' : ''}" aria-selected="${tab === 'std'}" data-a="gTab" data-t="std">${$t('Стандартный{0}', freeIn <= 0 ? '<i class="rw-dot"></i>' : m.tickets.std ? `<i class="g-cnt">${m.tickets.std}</i>` : '')}</button>
    </div>
    ${tab === 'verse' ? gbPick() + verse : std}`;
}

// Карта на выбор в наборе за Stars (стартовый: Legendary с 09.11.2026, раньше Epic) — название редкости.
function packPick(p) { return S.roster.rarity[p?.pick?.rarity || 'epic']?.label || 'Epic'; }

// Цена товара на кнопке. С 20.11.2026 (хозяин игры: «переведи на основном боте цену в рубли по нашему курсу» — магазин для
// проверки в ЮKassa, потом «поменяй цены на рубли на стенде тоже») русскому игроку шли рубли по его курсу 100 ⭐ = 181,99 ₽
// (`rub` у наборов в config.js); 26.11.2026 — снова звёзды у всех (хозяин игры: «сделай все цены в магазине в звездах»):
// PRICE_RUB выключен. Рубли и доллары остались в окне «Как оплатить?» — у способов оплаты деньгами. Нажатие — как было: это
// окно или счёт Telegram. Та же цена — у кнопок подарка (star-gift.js) и у пропуска в окне сезона (phase2.js)
const PRICE_RUB = false;
function priceRub(p) { return PRICE_RUB && p?.rub && lang() !== 'en' ? `${fmt(p.rub)}&nbsp;₽` : ''; }
function priceBtn(p) {
  const rub = priceRub(p);
  return `<button class="btn star-price" data-a="buyPack" data-id="${p.id}" aria-label="${rub || `${p.stars} Stars`}">${rub || `${p.stars}<span aria-hidden="true">${ICON.star}</span>`}</button>`;
}

// Не хватает искр на крутку: ближайший пак за Stars, который покрывает нехватку (с учётом ×2 на первую покупку),
// и стартовый набор, если он ещё доступен. «Все товары» ведут в магазин.
async function openTopUp(short, line = $t('Для этой крутки нужно ещё')) {
  if (!S.shop) S.shop = await api('shop', {}, { silent: true }).catch(() => null);
  const packs = S.shop?.packs || [];
  const plain = packs.filter((p) => !p.starter && !p.sub && !p.pass && !p.deal).sort((a, b) => a.stars - b.stars);
  const value = (p) => p.iskry * (p.double ? 2 : 1);
  const pick = plain.find((p) => value(p) >= short) || plain[plain.length - 1];
  const starter = packs.find((p) => p.starter);
  const card = (p, note) => `<div class="tu-card ${p.starter ? 'starter' : ''}">
      <img src="/visuals/stars/${esc(p.id)}.webp?v=2" alt="" width="256" height="256" onerror="this.src='/visuals/icons/iskry.webp?v=2'">
      <div class="grow"><b>${p.starter ? $t('Стартовый набор') : `${fmt(value(p))} ${pl(value(p), 'искра', 'искры', 'искр')}`}</b><small>${note}</small></div>
      ${priceBtn(p)}
    </div>`;
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button>
    <div class="tu-head"><img src="/visuals/sm/mascot-thinking.webp?v=2" alt="" width="320" height="292"><div><h2>${$t('Не хватает искр')}</h2><p>${line} <b>${RWS(short)}${fmt(short)}</b></p></div></div>
    ${pick ? card(pick, pick.double ? $t('первая покупка ×2') : value(pick) >= short ? $t('хватит на крутку') : $t('самый большой пак')) : $t('<div class="small muted">Магазин сейчас недоступен.</div>')}
    ${starter && starter !== pick ? card(starter, starter.ticketsVerse // с 25.11.2026 в наборе ещё крутки баннера
      ? $t('{0} искр, {1} круток, {2} на выбор{3}, один раз', fmt(starter.iskry), fmt(starter.ticketsVerse), packPick(starter), starter.autoBattle ? $t(' и автобой') : '')
      : $t('{0} искр, {1} на выбор{2}, один раз', fmt(starter.iskry), packPick(starter), starter.autoBattle ? $t(' и автобой') : '')) : ''}
    <button class="btn block tu-all" data-a="tab" data-t="shop">${$t('Все товары')}</button>`);
}

// Окно подписки «Блеск»: что даёт каждый день, сколько дней, до какого числа активна.
function subInfoHtml() {
  const sub = S.roster.sub;
  const pack = S.shop?.packs?.find((p) => p.sub);
  const act = S.me.sub?.active;
  const row = (ic, b, t) => `<div class="si-row"><i>${ic}</i><div class="grow"><b>${b}</b><small>${t}</small></div></div>`;
  // сундуков подиума без «Блеска» (me.daily.chestsPerDay — уже с подпиской, если она идёт); 18.11.2026 — «Блеск» даёт ещё один
  const chestBase = (S.me.daily?.chestsPerDay || 3) - (act ? sub.extraChests || 0 : 0);
  return `<button class="x" data-a="closeSheet">${ICON.close}</button>
    <div class="si-hero"><img src="/visuals/stars/sub.webp?v=3" alt="" width="256" height="256"><div><h2>${$t('Подписка «Блеск»')}</h2><p>${$t('{0} дней сияния{1}', sub.days, act ? ` ${$t('· активна до {0}', new Date(S.me.sub.until).toLocaleDateString(locale()))}` : '')}</p></div></div>
    ${row(RWS(sub.dailyIskry), `${$t('{0} искр каждый день', sub.dailyIskry)}`, `${$t('всего {0} за {1} дней', fmt(sub.dailyIskry * sub.days), sub.days)}`)}
    ${row(RW('ticket-std'), `${$t('{0} {1} каждый день', sub.dailyStd, pl(sub.dailyStd, 'крутка', 'крутки', 'круток'))}`, `${$t('стандартный пак, всего {0}', sub.dailyStd * sub.days)}`)}
    ${row(RW('chest-2'), `${$t('{0} сундука дня вместо одного', sub.boxes)}`, $t('второй сундук — искры или крутки'))}
    ${row(ICON.trophy.replace('<svg', '<svg fill="#ffc53d"'), `${$t('+{0} наградных побед в день', sub.extraWins)}`, $t('больше искр и очков сезона за бои'))}
    ${sub.extraChests ? row('<img class="rw-img" src="/visuals/icons/chest-podium.webp?v=2" alt="" width="160" height="160" decoding="async">',
      $t('{0} сундука подиума вместо {1}', chestBase + sub.extraChests, chestBase), $t('сундук — за каждые {0} наградных побед', S.me.daily?.chestEvery || 5)) : ''}
    ${pack ? `<button class="btn primary block si-buy" data-a="buyPack" data-id="${pack.id}">${act ? $t('Продлить') : $t('Оформить')} · ${priceRub(pack) || `${pack.stars} ${ICON.star}`}</button>` : ''}
    ${S.shop?.gifts?.some((p) => p.sub) ? `<button class="btn block sg-subgift" data-a="starGift" data-id="sub"><img class="sg-gic" src="/visuals/icons/gift.webp?v=2" alt="" width="160" height="160" decoding="async"><span>${$t('Подарить «Блеск» другому игроку')}</span></button>` : ''}`;
}

// Шансы за крутку — окном по кнопке «i». 16.11.2026, разбор: «полоски вероятностей вводят в заблуждение» (длина шла от корня
// из шанса: Common 50 % — почти вся полоса, Rare 30 % — три четверти) и «строки с осколками непонятны» («2 оск. · открыть 1»).
// Полос больше нет: цветная метка редкости, название, про осколки — словами, справа крупный процент. Ниже — история круток
// (хозяин игры: «и добавь историю круток в этот раздел»): последние 100 с сервера (gacha/history), грузится, когда окно открыто.
function gachaRatesHtml() {
  const g = S.roster.gacha;
  // осколки идут той тянке, что выпала; открывается она, когда наберёт свою норму (Common — сразу: за выпадение 2, нужно 1)
  const shardLine = (x) => {
    const got = `${x.drop} ${pl(x.drop, 'осколок', 'осколка', 'осколков')}`;
    return x.unlock <= x.drop ? $t('{0} за выпадение · тянка открывается сразу', got) : $t('{0} за выпадение · откроется, когда соберёшь {1}', got, x.unlock);
  };
  return `<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Шансы за крутку')}</h2>
    <div class="rate-list">${RARITY_ORDER.slice().reverse().map((r, k) => {
      const x = S.roster.rarity[r];
      return `<div class="rate" style="--rc:var(--r-${r});--k:${k}"><i class="rate-dot" aria-hidden="true"></i><div class="rate-txt"><b>${x.label}</b><small>${shardLine(x)}</small></div><span class="rate-pct">${(x.rate * 100).toLocaleString(locale())}%</span></div>`;
    }).join('')}</div>
    <div class="small muted rate-note">${$t('Осколки — части тянки. Собери нужное число осколков одной тянки — она откроется; лишние пойдут на её звёзды.')}</div>
    <div class="small muted rate-note">${$t('Гарант: Epic+ в каждой десятке, Legendary+ за {0}, Mythic за {1}. Счётчик общий для обоих баннеров и не сгорает при их смене.', g.pityLegendary, g.pityMythic)}</div>
    <h3 class="ph-h">${$t('История круток')}</h3>
    <div class="ph-list" id="pull-hist"><div class="ph-empty">${$t('Загружаю…')}</div></div>`;
}
// когда была крутка: «сегодня, 05:12», «вчера, 21:40», «14.11, 09:03»
function pullWhen(at) {
  const d = new Date(at), t = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400e3);
  if (diff === 0) return $t('сегодня, {0}', t);
  if (diff === 1) return $t('вчера, {0}', t);
  return `${d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })}, ${t}`;
}
// история: одна крутка или десятка — одной карточкой (у десятки один at), в ней тянки в том порядке, в каком выпали;
// Legendary и Mythic — залитой плашкой, открытые этой круткой — с пометкой.
// Страницами по PH_PER карточек (20.11.2026, хозяин игры: «сделай историю круток страницами чтоб можно было листать»):
// сто круток одиночками — сто карточек одной лентой. Страницы считает клиент из того, что пришло (gacha/history отдаёт
// последние 100); листалка внизу, перелистнул — окно возвращается к заголовку истории; окно открыли заново — первая страница
const PH_PER = 5;
const PH = { groups: [], page: 0 };
function pullGroups(items) {
  const groups = [];
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (last && last.at === it.at && last.kind === it.kind) last.items.push(it);
    else groups.push({ at: it.at, kind: it.kind, verse: it.verse, items: [it] });
  }
  return groups;
}
function pullHistHtml() {
  if (!PH.groups.length) return `<div class="ph-empty">${$t('Пока пусто — здесь появятся твои крутки.')}</div>`;
  const pages = Math.ceil(PH.groups.length / PH_PER);
  PH.page = Math.max(0, Math.min(PH.page, pages - 1));
  const list = PH.groups.slice(PH.page * PH_PER, (PH.page + 1) * PH_PER).map((gr) => {
    const name = gr.kind === 'verse' ? (S.VERSES[gr.verse]?.name || $t('Баннер верса')) : $t('Стандартный пак');
    const n = gr.items.length;
    return `<div class="ph-g"><div class="ph-gh"><b>${esc(name)} · ${n === 1 ? $t('1 крутка') : $t('{0} круток', n)}</b><span>${pullWhen(gr.at)}</span></div>
      <div class="ph-its">${gr.items.map((it) => `<span class="ph-it${rIdx(it.rarity) <= 1 ? ' hi' : ''}" style="--rc:var(--r-${it.rarity})"><i aria-hidden="true"></i>${esc(S.CARDS[it.id]?.name || it.id)}${it.unlocked ? `<em>${$t('открыта')}</em>` : ''}</span>`).join('')}</div></div>`;
  }).join('');
  const pager = pages < 2 ? '' : `<div class="ph-pager">
      <button class="btn ph-pg" data-a="phPage" data-d="-1" aria-label="${$t('Предыдущая страница')}"${PH.page === 0 ? ' disabled' : ''}>‹</button>
      <span class="ph-pn">${PH.page + 1} / ${pages}</span>
      <button class="btn ph-pg" data-a="phPage" data-d="1" aria-label="${$t('Следующая страница')}"${PH.page >= pages - 1 ? ' disabled' : ''}>›</button></div>`;
  return list + pager;
}
async function loadPullHistory() {
  let items = null; // api отдаёт data, а при ошибке бросает
  try { items = (await api('gacha/history', {}, { silent: true }))?.items || []; } catch {}
  const el = document.getElementById('pull-hist');
  if (!el) return; // окно уже закрыли
  PH.groups = items ? pullGroups(items) : [];
  PH.page = 0;
  el.innerHTML = items ? pullHistHtml() : `<div class="ph-empty">${$t('История не загрузилась — открой окно ещё раз.')}</div>`;
}

// обложка набора: своя у каждого верса, у стандартного — общая
const preloaded = new Set();
const packCover = (kind) => `/visuals/packs/${kind === 'verse' ? bannerSel().verse : 'std'}.webp?v=2`;
// где у картинки пакета кончается верхний обжим (доля высоты кадра) — по этой линии он срывается
const PACK_CUT = { aot: 0.0738, bleach: 0.0755, csm: 0.0545, ft: 0.0738, genshin: 0.0657, jjk: 0.0700, kny: 0.0745, naruto: 0.0725, onepiece: 0.0667, opm: 0.0755, std: 0.0686, sxf: 0.0745 };
const packCut = (kind) => PACK_CUT[kind === 'verse' ? bannerSel().verse : 'std'] ?? 0.07;
// Баннеры версов: с 09.11.2026 их два сразу (сначала новый, потом тот, что уйдёт раньше); старый сервер присылает
// один — banner. Выбранный — S.gBanner (по умолчанию новый).
const bannersOf = (m) => (m.banners?.length ? m.banners : m.banner ? [{ ...m.banner, isNew: false }] : []);
function bannerSel() {
  const list = bannersOf(S.me);
  return list.find((b) => b.verse === S.gBanner) || list[0];
}
// запрос крутки: на баннере — с выбранным версом
const pullParams = (kind, count, pay) => ({ kind, count, ...(pay ? { pay } : {}), ...(kind === 'verse' ? { banner: bannerSel().verse } : {}) });

// Арты выпавших карт качаем сразу, как пришёл результат, — пока идёт открытие пака.
// Раньше картинка начинала грузиться только в момент переворота, и на телефоне карта 2–3 секунды стояла пустой.
// Картинки держим до следующей крутки, чтобы браузер не выкинул их из памяти.
// Греем то, что покажется: каждая карта выходит на весь экран (полный арт), в веере и итоге десятки — мелко
// (уменьшенная копия).
let artWarm = new Map();
function warmArts(ids) {
  const next = new Map();
  const one = ids.length === 1;
  for (const id of ids) {
    const c = S.CARDS[id];
    if (!c?.art?.img) continue;
    const srcs = new Set([artSrc(c, one), c.art.img]);
    for (const src of srcs) {
      if (next.has(src)) continue;
      let w = artWarm.get(src);
      if (!w) {
        const im = new Image();
        im.decoding = 'async';
        im.src = src;
        w = { im, ready: (im.decode ? im.decode() : new Promise((r) => { im.onload = im.onerror = r; })).catch(() => {}) };
      }
      next.set(src, w);
    }
  }
  artWarm = next;
}
// перед показом карты ждём её картинки, но не дольше 1,5 с — дальше пусть догружаются на открытой карте
const artReady = (id) => {
  const c = S.CARDS[id];
  const waits = [...new Set([artSrc(c, (S.lastPull || []).length === 1), c?.art?.img])].map((src) => artWarm.get(src)?.ready).filter(Boolean);
  return Promise.race([Promise.all(waits), new Promise((r) => setTimeout(r, 1500))]);
};

async function showPullResults(results, kind = 'std') {
  warmArts(results.map((r) => r.id));
  for (const r of results) if (S.CARDS[r.id]?.rarity === 'mythic') scenes.prepare(r.id); // картинки своей сцены — пока идёт открытие пака
  const one = results.length === 1;
  S.lastPull = results;
  S.lastPullKind = kind;
  const best = results.map((r) => S.CARDS[r.id].rarity).sort((a, b) => rIdx(a) - rIdx(b))[0];
  // «Повышение» (разбор 16.11.2026): примерно в каждой пятой десятке с Epic и выше лучшая карта — если она одна такой
  // редкости — лежит в веере рубашкой на ступень ниже (и пакет разгорается только до неё), а поднятая крупно меняется
  // на настоящую (fx.js packSeq: upgrade). Только показ: что выпало, решил сервер.
  let up = null;
  if (!one && rIdx(best) <= 2 && results.filter((r) => S.CARDS[r.id].rarity === best).length === 1 && Math.random() < UPGRADE_CHANCE) {
    const k = results.findIndex((r) => S.CARDS[r.id].rarity === best);
    up = { k, from: RARITY_ORDER[rIdx(best) + 1] };
    fx.warmImages([fx.backSrc(best, S.CARDS[results[k].id].verse)]); // настоящая рубашка — к смене без пустого кадра
  }
  // полноразмерные рубашки всех выпавших (и «повышенной» — её нижней редкости) — сразу: крупная карта поднимается из веера с
  // ними (fx.js packSeq: rise), и на живом сервере они не успевали скачаться — на подъёме и развороте была пустая рамка
  // (21.11.2026, «когда скейл крутки идет обложка пропадает»). Качаются и расшифровываются, пока пак рвут
  fx.warmImages([...new Set(results.map((r, i) => fx.backSrc(up && up.k === i ? up.from : S.CARDS[r.id].rarity, S.CARDS[r.id].verse)))]);
  // Порядок: пак рвётся → веер рубашек → карты по одной на весь экран (Legendary, Mythic и собранные из осколков —
  // своими сценами) → итог. Окно итога открывается прямо под сценой пака (без выезда снизу), открытые карты из веера
  // перелетают на свои места в нём — fx.openPack зовёт handoff в конце. Пак пропустили (или анимации выключены) —
  // сцены редких всё равно играют, потом окно открывается обычным образом.
  let opened = false, shown = false, single = null;
  const openResults = (handoff = false) => {
    if (opened) return;
    opened = true;
    // сразу по редкости (Mythic первыми), при равной — в порядке выпадения; data-i — номер в наборе (по нему летят карты из веера)
    const order = results.map((r, i) => ({ r, i })).sort((a, b) => rIdx(S.CARDS[a.r.id].rarity) - rIdx(S.CARDS[b.r.id].rarity) || a.i - b.i);
    // Десятка — витриной (разбор 16.11.2026): лучшая карта (первая) крупно по центру, по бокам — четыре следующие, ниже
    // ряд из пяти (.pull-res.showcase в skin.css). Метку «★ готова» (хватает осколков на звезду) хозяин игры убрал:
    // «давай готова уберем полностью».
    const items = order.map(({ r, i }, k) => {
      const c = S.CARDS[r.id];
      const tag = r.unlocked ? $t('<div class="tag new">Открыта!</div>') : r.isNew ? $t('<div class="tag new">Новая</div>') : `<div class="tag muted tag-shard" style="--rc:var(--r-${c.rarity})">${ICON.shardOf(`var(--r-${c.rarity})`)}+${r.shards}</div>`;
      // нажатие по карте — её карточка, закрыл карточку — снова этот итог (pullCard, closeSheet)
      return `<div class="flip open${!one && !k ? ' hero' : ''}" data-a="pullCard" data-i="${i}" data-r="${c.rarity}" data-v="${c.verse}" data-id="${r.id}" style="--rc:var(--r-${c.rarity});--d:${k}"><div class="in"><div class="back"></div><div class="front">${cardHtml(r.id, { noVerse: !one, preview: true, anim: one, noSkin: true })}</div></div>${tag}</div>`;
    }).join('');
    const n = one ? 1 : 10;
    openSheet(`<div class="pr-head"><span>${kind === 'verse' ? `${$t('Баннер «{0}»', esc(bannerSel().name))}` : $t('Стандартный пак')}</span><h2>${one ? $t('Твоя карта') : `${$t('{0} {1} из набора', results.length, pl(results.length, 'карта', 'карты', 'карт'))}`}</h2></div>
      <div class="pull-res shown ${one ? 'one' : 'showcase'}">${items}</div>
      <div class="btns pr-btns" style="margin-top:14px"><button class="btn pr-again" data-a="pullAgain" data-kind="${kind}" data-n="${n}">${$t('Ещё {0}', n)}</button><button class="btn primary" data-a="closeSheet">${$t('Готово')}</button></div>
      <div class="pull-brag">${p2.bragButton(results)}</div>`);
    if (handoff) {
      const sheet = $('#overlay .sheet');
      if (sheet) sheet.style.animation = 'none';
      $('#overlay .pull-res')?.classList.add('handoff');
      // сводка под сеткой — сразу, но невидимой (07.12.2026, хозяин игры: «очень резко появляется совсем не плавно»):
      // окно прижато к низу экрана и растёт вверх до 92vh, и сводка, вставленная после посадки карт, за один кадр поднимала
      // его на свою высоту, а на невысоком экране сталкивала кнопки за край. Место занято до полёта — места карт меряются
      // следом, в том же вызове, карты летят в окончательные клетки; pullSummary() в конце её только проявляет. Сбой сборки
      // не должен оставить игрока без окна (handoff зовётся внутри try в fx.openPack) — тогда сводку соберут в конце, как раньше
      try { pullSummary(true); } catch (e) { console.error(e); }
    }
  };
  await fx.openPack({ best: up ? up.from : best, count: results.length, title: kind === 'verse' ? `${$t('Баннер «{0}»', esc(bannerSel().name))}` : $t('Стандартный пак'),
    art: `/banners/${kind === 'verse' ? bannerSel().verse : 'std'}.webp?v=2`, cover: packCover(kind), cut: packCut(kind),
    rarities: results.map((r, k) => (k === up?.k ? up.from : S.CARDS[r.id].rarity)), verses: results.map((r) => S.CARDS[r.id].verse), kind,
    faces: results.map((r) => cardHtml(r.id, { preview: true, noVerse: true, noSkin: true })), // лица — в веер заранее (fx.openPack)
    sequence: async (seq) => { single = await pullSequence(seq, results, up); shown = true; },
    // карта k из веера летит на своё место в итоге (он уже по редкости) — цели в порядке набора; у одной крутки итог
    // прямо на экране показа (seq.final), окна нет
    handoff: one ? null : () => { openResults(true); return results.map((_, i) => document.querySelector(`#overlay .pull-res .flip[data-i="${i}"] .in`)).filter(Boolean); } });
  if (single) {
    // одна крутка закрыта с экрана показа: страница круток обновляется (гарант, коллекция), как при закрытии окна итога
    S.hold = null;
    render();
    tut.emit('flipped');
    if (single === 'again') setTimeout(() => H.pull({ kind, n: 1 }), 60);
    // «Похвастаться» на экране показа (28.11.2026): экран уже закрыт — окно с картинкой для сторис открывается поверх
    // страницы; ошибка — как у нажатия кнопки (общий обработчик data-a)
    if (single === 'brag') {
      setTimeout(() => Promise.resolve(H.brag({ id: results[0].id })).catch((e) => { if (!e.shown) { console.error(e); toast($t('Что-то пошло не так'), true); } }), 60);
    }
    return;
  }
  if (!shown) for (const r of results) if (isSpecial(r)) { await artReady(r.id); await playSpecial(r); }
  openResults();
  tut.emit('flipped');
  pullSummary();
}

// Legendary и Mythic выходят своими сценами, карта, собранная из осколков, — сценой сборки.
const isSpecial = (r) => rIdx(S.CARDS[r.id].rarity) <= 1 || r.unlocked;
const pullGain = (r) => (r.unlocked ? $t('Открыта!') : r.isNew ? $t('Новая') : `+${r.shards} ${pl(r.shards, 'осколок', 'осколка', 'осколков')}`);
function playSpecial(r) {
  const c = S.CARDS[r.id];
  if (rIdx(c.rarity) > 1) return showUnlock(r.id);
  const options = { cardHtml: cardHtml(c.id, { preview: true, anim: true }), label: esc(S.roster.rarity[c.rarity].label),
    name: esc(c.name), sub: `${esc(S.VERSES[c.verse].name)} · ${pullGain(r)}`, art: artSrc(c, true) };
  if (c.rarity === 'mythic') return scenes.play(c.id, options);
  // у Legendary «Новая!» / «Открыта!» — наклейкой на карте (разбор 16.11.2026), в строке под именем — только верс
  const badge = r.unlocked ? $t('Открыта!') : r.isNew ? $t('Новая!') : '';
  return fx.legendReveal({ ...options, sub: badge ? esc(S.VERSES[c.verse].name) : options.sub, badge, back: fx.backSrc('legendary', c.verse), look: scenes.legendLook(c.verse) });
}
// Карты набора на весь экран (fx.openPack → seq). С 16.11.2026 — по разбору круток:
// — в десятке Common и Rare переворачиваются разом, волной прямо в веере (seq.wave); крупно по одной — Epic и выше;
// — порядок — по возрастанию редкости, лучшая последней (при равной — как выпали): каждая следующая не хуже прежней;
// — Legendary и Mythic — своими сценами, собранная из осколков Epic — трещинами прямо в показе;
// — одна крутка: карта остаётся на экране, под ней — что дала и «Ещё 1» / «Готово» (seq.final, окна «Твоя карта» нет).
// «Пропустить» — оставшиеся Epic ложатся в веер разом, Legendary и Mythic всё равно играют. Ответ — выбор на итоге
// одной крутки ('again' | 'done' | 'brag' — «Похвастаться», окно открывает showPullResults) или null у десятки. up — «повышение» лучшей карты десятки ({ k, from }, showPullResults).
const UPGRADE_CHANCE = 0.2;
async function pullSequence(seq, results, up = null) {
  const one = results.length === 1;
  const rar = (r) => S.CARDS[r.id].rarity;
  const plain = (r) => rIdx(rar(r)) >= 3; // Common и Rare
  const face = (r) => cardHtml(r.id, { preview: true, noVerse: true, noSkin: true });
  const big = (r, more = {}) => ({ html: cardHtml(r.id, { preview: true, big: true, noSkin: true }), rarity: rar(r), label: esc(S.roster.rarity[rar(r)].label), name: esc(S.CARDS[r.id].name),
    tag: r.unlocked || r.isNew ? `<b>${pullGain(r)}</b>` : `${ICON.shardOf(`var(--r-${rar(r)})`)}${pullGain(r)}`, face: face(r), ...more });
  const order = results.map((r, k) => ({ r, k })).sort((a, b) => rIdx(rar(b.r)) - rIdx(rar(a.r)) || a.k - b.k);
  if (!one) {
    const wave = order.filter(({ r }) => plain(r));
    await seq.wave(wave.map(({ r, k }) => ({ k, face: face(r), fresh: r.unlocked ? $t('открыта') : r.isNew ? $t('новая') : '' })), waveNote(wave.map((x) => x.r)));
  }
  for (const { r, k } of order) {
    if (!one && plain(r)) continue;
    const from = up?.k === k ? up.from : ''; // рубашка была на редкость ниже — поднятая, она «повысится»
    if (rIdx(rar(r)) <= 1) {
      await artReady(r.id);
      await seq.lift(k, rar(r), from);
      await playSpecial(r);
      await seq.back(k, face(r));
    } else if (seq.skipped) seq.land(k, face(r));
    else {
      await artReady(r.id);
      await seq.show(k, big(r, { assemble: !!r.unlocked, stay: one, from }));
    }
  }
  if (!one) return null;
  const r = results[0];
  // Legendary и Mythic уже открылись своей сценой — на итог карта поднимается из веера лицом
  if (rIdx(rar(r)) <= 1) await seq.show(0, big(r, { faceUp: true, stay: true }));
  const choice = await seq.final(singleInfo(r, results));
  // «Готово» — карта улетает во вкладку «Коллекция», пока экран показа гаснет (fx.cardsTo). Кадром позже: экран показа
  // к тому времени уже вернул страницу (sceneCover), и у меню есть место
  if (choice === 'done') {
    const card = document.querySelector('.op-wrap .sq-card .sq-front .card'), src = flyCardSrc(card);
    if (src) { card.closest('.sq-card').style.visibility = 'hidden'; requestAnimationFrame(() => fx.cardsTo([src], navCollection, pullFlyLabel(results))); }
  }
  return choice;
}
// подпись волны десятки: сколько каких и что дали — «Rare ×2 · Common ×5», «новых: 2 · осколков: +9»
function waveNote(rs) {
  const count = {};
  for (const r of rs) count[S.CARDS[r.id].rarity] = (count[S.CARDS[r.id].rarity] || 0) + 1;
  const fresh = rs.filter((r) => r.isNew || r.unlocked).length;
  const shards = rs.reduce((sum, r) => sum + (r.shards || 0), 0);
  const chips = RARITY_ORDER.filter((x) => count[x]).map((x) => `<span class="sq-rar" style="--sc:var(--r-${x})">${esc(S.roster.rarity[x].label)} ×${count[x]}</span>`).join('');
  const line = [fresh ? `${$t('новых: {0}', fresh)}` : '', shards ? `${$t('осколков: +{0}', fmt(shards))}` : ''].filter(Boolean).join(' · ');
  return `<span class="sq-wave">${chips}</span>${line ? `<span class="sq-tag">${line}</span>` : ''}`;
}
// Итог одной крутки под картой: куда сдвинули осколки (до открытия / до новой звезды) и кнопки; у Legendary и Mythic —
// ещё «Похвастаться» (была в окне «Твоя карта»).
function singleInfo(r, results) {
  const c = S.CARDS[r.id], e = S.me.cards[r.id] || {};
  const need = S.roster.rarity[c.rarity].unlock;
  let line, p = null, p0 = 0; // p0 — где шкала была до крутки: заполнение доезжает от неё
  const now = e.shards || 0, before = Math.max(0, now - (r.shards || 0));
  const bar = (of) => { p = Math.min(now, of) / of; p0 = Math.min(before, of) / of; };
  if (r.unlocked) line = $t('Карта открыта — она уже в коллекции');
  else if (!e.unlocked) { const have = Math.min(now, need); line = $t('Осколков {0} из {1} — до открытия ещё {2}', have, need, need - have); bar(need); }
  else if (e.starNeed) { const have = Math.min(now, e.starNeed); line = have >= e.starNeed ? $t('Хватит на новую звезду!') : $t('До новой звезды: {0} из {1}', have, e.starNeed); bar(e.starNeed); }
  else line = $t('Все звёзды собраны — осколки можно продать или перековать');
  return `<div class="sq-prog" style="--rc:var(--r-${c.rarity})">${p !== null ? `<i class="sq-bar"><i style="--p:${p.toFixed(3)};--p0:${p0.toFixed(3)}"></i></i>` : ''}<small>${p !== null ? ICON.shardOf(`var(--r-${c.rarity})`) : ''}${line}</small></div>
    <div class="sq-btns"><button class="btn" type="button" data-sq="again">${$t('Ещё {0}', 1)}</button><button class="btn primary" type="button" data-sq="done">${$t('Готово')}</button></div>
    ${rIdx(c.rarity) <= 1 ? p2.bragButton(results, true) : ''}`;
}

// Чем платить за крутку: двумя карточками с картинками билета и искр; у выгодного — метка.
function openPayChoice(kind, count) {
  const g = S.roster.gacha, m = S.me;
  const have = m.tickets[kind] || 0;
  const unit = count === 10 ? (g.topUp10 ?? g.cost1) : g.cost1; // недостающая в десятке — по цене десятки
  const use = Math.min(have, count), missing = count - use, extra = missing * unit;
  const cost = count === 10 ? g.cost10 : g.cost1;
  const tic = RW(kind === 'verse' ? 'ticket-verse' : 'ticket-std');
  const tname = kind === 'verse' ? [$t('крутка баннера'), $t('крутки баннера'), $t('круток баннера')] : [$t('крутка'), $t('крутки'), $t('круток')];
  const okT = m.iskry >= extra, okI = m.iskry >= cost;
  const off = count === 10 ? Math.round((1 - g.cost10 / (10 * g.cost1)) * 100) : 0;
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button>
    <div class="pc-head"><img src="/visuals/sm/mascot-thinking.webp?v=2" alt="" width="320" height="292"><div><span>${kind === 'verse' ? `${$t('Баннер «{0}»', esc(bannerSel().name))}` : $t('Стандартный пак')}</span><h2>${count === 1 ? $t('Открыть 1 крутку') : `${$t('Открыть {0} круток', count)}`}</h2></div></div>
    <div class="pay-opts">
      <button class="pay-o tix" data-a="pullPay" data-kind="${kind}" data-n="${count}" data-pay="tickets" ${okT ? '' : 'disabled'}>
        ${!missing ? $t('<em class="pc-tag">искры не тратятся</em>') : ''}
        <i class="pay-ic">${tic}</i><b>${$t('За крутки')}</b>
        <span>${tic}${use}${missing ? ` + ${RWS(extra)}${fmt(extra)}` : ''}</span>
        <small>${missing ? `${$t('{0} {1} и {2} {3} по {4} искр', use, pl(use, ...tname), missing, pl(missing, 'недостающая', 'недостающие', 'недостающих'), unit)}` : `${$t('спишется {0} {1}', use, pl(use, ...tname))}`}</small>
      </button>
      <button class="pay-o isk" data-a="pullPay" data-kind="${kind}" data-n="${count}" data-pay="iskry" ${okI ? '' : 'disabled'}>
        ${off > 0 ? `<em class="pc-tag gold">${$t('−{0}% за десятку', off)}</em>` : ''}
        <i class="pay-ic">${RWS(cost)}</i><b>${$t('За искры')}</b>
        <span>${RWS(cost)}${fmt(cost)}</span>
        <small>${$t('крутки останутся')}</small>
      </button>
    </div>
    <div class="pay-have"><span>${$t('У тебя')}</span><b>${tic}${have}</b><b>${RW('iskra')}${fmt(m.iskry)}</b></div>`);
}

async function pullPack(endpoint, kind, params) {
  if (S.openingPack || $('.pull-res')) return;
  S.openingPack = true;
  // пока набор открывается и карты не просмотрены, страница круток показывает старые
  // гарант и коллекцию — иначе по сбросу счётчика видно, что выпал Mythic
  S.hold = { pity: JSON.parse(JSON.stringify(S.me.pity)), owned: new Set(Object.keys(S.me.cards).filter((id) => S.me.cards[id]?.unlocked)) };
  // картинки экрана пака — расшифровываются, пока идёт запрос
  fx.warmImages([packCover(kind), `/banners/${kind === 'verse' ? bannerSel().verse : 'std'}.webp?v=2`, '/visuals/logo-mark.webp']);
  try {
    const result = await api(endpoint, params);
    // страница круток под сценой обновится кадром позже — в первом кадре браузер рисует только сцену
    requestAnimationFrame(() => requestAnimationFrame(() => render()));
    await showPullResults(result.results, kind);
    tut.emit('pulled');
  } catch (e) {
    S.hold = null; // крутка не прошла — показываем как есть
    if (/баннер уже закончился|banner has already ended/.test(e.message || '')) api('me', {}, { silent: true }).then(() => render()).catch(() => {});
    throw e;
  } finally {
    S.openingPack = false;
  }
}

// Итог набора из нескольких карт: когда все открыты, карты плавно выстраиваются по редкости
// (лучшие первыми), внизу — сколько каких, сколько новых и осколков.
// hold (07.12.2026) — окно итога открылось под сценой пака (openResults(true)): сводка встаёт сразу, невидимой (ux-sum-hold
// в skin.css), её место занято до полёта карт. Следующий вызов — карты сели — только проявляет её на месте (ux-sum-in); так
// же и итог, вернувшийся из карточки (там — без движения, ux-back). Без сцены пака (пропустили, «меньше движения») — как
// раньше: обычная сводка сразу. Окно — только живое (#overlay): «призраки» закрытия и смены окна — копии в body.
function pullSummary(hold = false) {
  const grid = $('#overlay .pull-res:not(.one)');
  const ready = grid?.nextElementSibling;
  if (ready?.classList.contains('pull-sum')) { if (!hold) ready.classList.replace('ux-sum-hold', 'ux-sum-in'); return; }
  const flips = grid ? [...grid.querySelectorAll('.flip')] : [];
  if (!flips.length || grid.dataset.sorted || flips.some((f) => !f.classList.contains('open'))) return;
  const res = S.lastPull || [];
  // карты уже стоят по редкости (openResults рисует их так сразу) — здесь только сводка под ними
  const count = {};
  for (const f of flips) count[f.dataset.r] = (count[f.dataset.r] || 0) + 1;
  const fresh = res.filter((r) => r.isNew || r.unlocked).length;
  const opened = res.filter((r) => r.unlocked).length;
  const shards = res.reduce((sum, r) => sum + (r.shards || 0), 0);
  grid.insertAdjacentHTML('afterend', `<div class="pull-sum${hold ? ' ux-sum-hold' : ''}">
    <div class="pull-sum-r">${RARITY_ORDER.filter((r) => count[r]).map((r) => `<span class="chip" style="--rc:var(--r-${r})"><i></i>${esc(S.roster.rarity[r].label)} ×${count[r]}</span>`).join('')}</div>
    <div class="small">${[fresh ? `${$t('новых: {0}', fresh)}` : '', opened ? `${$t('открыто карт: {0}', opened)}` : '', shards ? `${$t('осколков: +{0}', fmt(shards))}` : ''].filter(Boolean).join(' · ')}</div>
    ${pullVerses(res)}
  </div>`);
  grid.dataset.sorted = '1'; // после вставки: сборка упала — следующий вызов соберёт сводку заново
}
// Прогресс версов под итогом (разбор 16.11.2026): «Наруто 8/15 +1 · до «Знатока» ещё 7». Баннер верса — всегда его верс,
// стандартный пак — версы, где эта крутка открыла карты (до трёх, где открыто больше — выше). Шкала доезжает от прежнего.
function pullVerses(res) {
  const plus = {};
  for (const r of res) if (r.unlocked) { const v = S.CARDS[r.id].verse; plus[v] = (plus[v] || 0) + 1; }
  const vids = S.lastPullKind === 'verse' ? [S.CARDS[res[0]?.id]?.verse] : Object.keys(plus).sort((a, b) => plus[b] - plus[a]).slice(0, 3);
  return vids.filter((vid) => S.VERSES[vid] && vid !== 'special').map((vid) => {
    const v = S.VERSES[vid], cs = verseCards(vid);
    if (!cs.length) return '';
    const have = cs.filter((c) => S.me.cards[c.id]?.unlocked).length, add = Math.min(plus[vid] || 0, have), full = have >= cs.length;
    return `<div class="pull-vp${full ? ' full' : ''}" style="--vc:${v.color};--p:${(have / cs.length).toFixed(3)};--p0:${((have - add) / cs.length).toFixed(3)}">
      <i class="pull-vp-ic">${VICON(vid)}</i>
      <div class="grow"><div class="pull-vp-t"><b>${esc(v.name)}</b><span>${have}/${cs.length}${add ? ` <em>+${add}</em>` : ''}</span></div>
        <i class="pull-vp-bar"><i></i></i>
        <small>${full ? $t('Все собраны — титул «Знаток {0}» твой', esc(v.name)) : `${$t('до «Знатока» ещё {0}', cs.length - have)}`}</small></div></div>`;
  }).join('');
}

// Карта собрана из осколков: кусочки слетаются в карту.
function showUnlock(id) {
  const c = S.CARDS[id];
  return fx.unlockReveal({ cardHtml: cardHtml(id, { preview: true, big: true }), name: esc(c.name), rarity: c.rarity,
    sub: `${esc(S.roster.rarity[c.rarity].label)} · ${esc(S.VERSES[c.verse].name)}` });
}

// ---------- Коллекция ----------
function collectionPage() {
  // «Вещи» — четвёртая вкладка, если сервер их умеет и игроку они открыты (items.js); ряд из четырёх помечен data-n —
  // второй класс ряду вкладок раздела давать нельзя (skin.css)
  const items = itm.on();
  if (S.colTab === 'items' && !items) S.colTab = 'cards';
  // «Эмодзи» — колода (26.11.2026), если сервер её отдаёт (me.profile.emoDeck)
  const emo = Array.isArray(S.me?.profile?.emoDeck);
  if (S.colTab === 'emotes' && !emo) S.colTab = 'cards';
  const nTabs = 3 + (items ? 1 : 0) + (emo ? 1 : 0);
  const tabs = `<div class="tabs" data-tabs="col"${nTabs > 3 ? ` data-n="${nTabs}"` : ''}><button class="${S.colTab === 'cards' ? 'on' : ''}" data-a="colTab" data-t="cards">${$t('Карты')}</button><button class="${S.colTab === 'team' ? 'on' : ''}" data-a="colTab" data-t="team">${$t('Команда')}</button><button class="${S.colTab === 'forge' ? 'on' : ''}" data-a="colTab" data-t="forge">${$t('Перековка')}</button>${items ? `<button class="${S.colTab === 'items' ? 'on' : ''}" data-a="colTab" data-t="items">${$t('Вещи')}</button>` : ''}${emo ? `<button class="${S.colTab === 'emotes' ? 'on' : ''}" data-a="colTab" data-t="emotes">${$t('Эмодзи')}</button>` : ''}</div>`;
  return tabs + (S.colTab === 'team' ? teamPage() : S.colTab === 'forge' ? p2.forgePage() : S.colTab === 'items' ? itm.page() : S.colTab === 'emotes' ? emotesPage() : cardsPage());
}

// ---------- вкладка «Эмодзи» (26.11.2026, хозяин игры: «для эмодзи сделаем свою вкладку рядом с вещами и оформим ее в стиле бота
// чтобы она была как в клеш рояле чтобы можно было выбирать до 8 эмодзи активными») ----------
// Сверху — активные: восемь мест (в лотке боя и чата — только они; me.profile.emoDeck), ниже — все свои: прежние десять и наборы
// акций; набор, который сейчас продаётся в магазине, — замком и кнопкой в магазин. Как в Clash Royale: нажал на эмодзи — оно «в
// руке» (играет живой стикер с голосом), нажал на место — встало туда (уже активное — меняются местами); есть свободное место —
// встаёт сразу. Активное «в руке» можно убрать (последнее — нельзя). Каждое изменение уходит сразу (profile { emoDeck }), по
// очереди; отказ — прежняя колода. Страница меняется на месте (emSync), без перерисовки всего экрана. Стили — блок EMODECK26.
function emotesPage() {
  const deck = emoDeck(), mine = emoMine(), packs = emoPacks();
  const pick = S.emPick && mine.includes(S.emPick.e) ? S.emPick : null;
  if (!S.shop && !S.emShopAsk && !S.pv) { // какая акция идёт — из магазина (один раз за заход)
    S.emShopAsk = true;
    api('shop', {}, { silent: true }).then((r) => { if (!S.shop) S.shop = r; if (S.tab === 'collection' && S.colTab === 'emotes') emSync(); }).catch(() => {});
  }
  if (!S.pv) emoAnimLoad(mine);
  const img = (id) => `<img src="${emoteSrc(id)}" alt="" width="256" height="256" draggable="false" decoding="async">`;
  const slot = (i) => {
    const id = deck[i];
    return `<button class="ux-em-slot${id ? '' : ' empty'}${pick?.from === 'deck' && pick.e === id ? ' picked' : ''}${pick ? ' aim' : ''}" data-a="emSlot" data-i="${i}"${id ? ` data-e="${id}"` : ''} aria-label="${id ? esc(emoName(id)) : $t('Пустое место')}">${id ? img(id) : '<i aria-hidden="true">+</i>'}</button>`;
  };
  const tile = (id, lock = false) => `<button class="ux-em-t${deck.includes(id) ? ' in' : ''}${pick?.e === id ? ' picked' : ''}${lock ? ' lock' : ''}" data-a="${lock ? 'emLocked' : 'emPick'}" data-e="${id}" aria-label="${esc(emoName(id))}">${img(id)}<b>${esc(emoName(id))}</b>${deck.includes(id) ? `<i class="ux-em-in">${$t('активно')}</i>` : ''}${lock ? `<i class="ux-em-lk" aria-hidden="true">${LOCK_SVG}</i>` : ''}</button>`;
  const head = (t, n, cls = '') => `<div class="ux-em-h${cls}"><h3>${t}</h3><small>${n}</small></div>`;
  const sale = (S.shop?.packs || []).filter((p) => p.deal && p.looks?.emotes && EMOTE_PACKS[p.looks.emotes] && !packs.includes(p.looks.emotes));
  const hint = pick ? (pick.from === 'deck' ? $t('Нажми на другое место — поменяю местами') : $t('Нажми на место — поставлю «{0}» туда', esc(emoName(pick.e))))
    : deck.length < EMO_DECK_MAX ? $t('Нажми на эмодзи ниже — встанет на свободное место') : $t('Нажми на эмодзи ниже, потом — на место, где ему стоять');
  return `<div class="ux-em">
    <div class="ux-em-hero"><h2>${$t('Эмодзи')}</h2><p>${$t('Восемь активных — в бою и в чате гильдии')}</p></div>
    <section class="ux-em-deck">${head($t('Активные'), `${deck.length}/${EMO_DECK_MAX}`)}
      <div class="ux-em-slots">${Array.from({ length: EMO_DECK_MAX }, (_, i) => slot(i)).join('')}</div>
      <div class="ux-em-bar">${pick ? `<i class="ux-em-hand" aria-hidden="true">${img(pick.e)}</i>` : ''}<span>${hint}</span>${pick?.from === 'deck' && deck.length > 1 ? `<button class="btn ux-em-out" data-a="emUnslot">${$t('Убрать')}</button>` : ''}${pick ? `<button class="btn ux-em-x" data-a="emCancel" aria-label="${$t('Отмена')}">${ICON.close}</button>` : ''}</div>
    </section>
    <section class="ux-em-col">${head($t('Обычные'), EMO_IDS.length)}<div class="ux-em-grid">${EMO_IDS.map((id) => tile(id)).join('')}</div>
      ${packs.map((k) => `${head(`«${esc($t(EMOTE_PACKS[k].name))}»`, EMOTE_PACKS[k].ids.length, ' pack')}<div class="ux-em-grid">${EMOTE_PACKS[k].ids.map((id) => tile(id)).join('')}</div>`).join('')}
      ${sale.map((p) => `${head(`«${esc($t(EMOTE_PACKS[p.looks.emotes].name))}»`, $t('в акции'), ' pack lock')}<div class="ux-em-grid">${EMOTE_PACKS[p.looks.emotes].ids.map((id) => tile(id, true)).join('')}</div>
        <button class="btn primary block ux-em-shop" data-a="tab" data-t="shop">${$t('В магазин — «{0}»', esc(p.name || ''))}</button>`).join('')}
    </section>
  </div>`;
}
const LOCK_SVG = '<svg viewBox="0 0 24 24"><path d="M7 10V8a5 5 0 0110 0v2" fill="none" stroke="currentColor" stroke-width="2.4"/><rect x="5" y="10" width="14" height="10" rx="2.5" fill="currentColor"/></svg>';
// черепок по краям плашки «Эксклюзив · больше не вернётся» на карточке акции (26.11.2026, dealCard)
const SKULL_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M12 2.5C7.3 2.5 3.5 6.1 3.5 10.6c0 2.6 1.3 4.9 3.3 6.4V20c0 .8.7 1.5 1.5 1.5h7.4c.8 0 1.5-.7 1.5-1.5v-3c2-1.5 3.3-3.8 3.3-6.4 0-4.5-3.8-8.1-8.5-8.1zM8.7 9.1a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2zm6.6 0a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2zM12 14.2l-1.1 1.9h2.2zm-1.6 4.1h.9v3.2h-.9zm2.3 0h.9v3.2h-.9z"/></svg>';
// страница меняется на месте: выбор и колода без перерисовки всего экрана (прокрутка остаётся); play — живой стикер с голосом,
// at — где он играет: на плитке, по которой нажали (tile), на месте колоды (slot) или «в руке» — в строке подсказки (hand)
function emSync(play = '', at = 'tile') {
  const box = $('#content .ux-em');
  if (!box) return;
  const t = document.createElement('div');
  t.innerHTML = emotesPage();
  box.replaceWith(t.firstElementChild);
  if (play) {
    const im = at === 'hand' ? $('#content .ux-em-hand img') : at === 'slot' ? $(`#content .ux-em-slot[data-e="${play}"] img`) : $(`#content .ux-em-t[data-e="${play}"] img`);
    if (im) emoLiveImg(im, play, true);
  }
}
// сохранить колоду: сразу на экране, запросы — по очереди; отказ — прежняя колода
function emSave(next, play = '', at = 'tile') {
  const was = emoDeck();
  S.me.profile.emoDeck = next;
  emSync(play, at);
  haptic('light');
  S.emQ = (S.emQ || Promise.resolve()).then(() => api('profile', { emoDeck: next }, { silent: true }))
    .catch(() => { S.me.profile.emoDeck = was; emSync(); toast($t('Не получилось сохранить — попробуй ещё раз'), true); });
}

// Какие открытые карты игрок уже видел — новые помечаются «новая» (хранится в браузере).
function seenSet() {
  if (S.seen) return S.seen;
  const key = `uwuSeen:${S.me.id}`;
  let list = null;
  try { list = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  const open = S.roster.cards.filter((c) => S.me.cards[c.id]?.unlocked).map((c) => c.id);
  S.seen = new Set(list || open); // первый запуск: всё, что уже есть, считаем виденным
  if (!list) saveSeen();
  return S.seen;
}
function saveSeen() { try { localStorage.setItem(`uwuSeen:${S.me.id}`, JSON.stringify([...S.seen])); } catch {} }
function markSeen(id) { const s = seenSet(); if (!s.has(id)) { s.add(id); saveSeen(); } }

// Коллекция по разбору 16.11.2026 («оцени как опытный дизайнер», хозяин игры выбрал «1 2 3 4 5 6 11 12 13»): над картами —
// кольца версов и одна строка: поиск по имени, «Фильтр» (редкость, порядок, «Открытые», «Избранные» — листом снизу,
// cfSheetHtml; на кнопке — сколько условий выбрано), галерея артов и размер карт. Было три ряда, и первая карта начиналась
// на 359 px из 844. Заголовки версов прилипают при прокрутке (skin.css), у выбранного верса заголовка нет — над картами его
// шапка (verseHead). Избранные (сердечко в карточке, me.favs) — первыми при любом порядке.
// Поиск — на месте, без перерисовки (cardSearch): карты, что не подходят, прячутся, а поле и клавиатура остаются; поэтому
// карты свёрнутых разделов тоже лежат на странице (спрятаны стилем, .cv-list.searching их показывает).
const cqNorm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();
const cqHit = (c, q) => !q || cqNorm(c.name).includes(q) || cqNorm(S.VERSES[c.verse]?.name).includes(q);
const favSet = () => new Set(Array.isArray(S.me?.favs) ? S.me.favs : []);
// число на кнопке «Фильтр»; стиль, роль и «Можно поднять» — с разбора «Карт» 16.11.2026 (пункт 10)
const cfCount = () => (S.fRarity !== 'all') + (S.fStyle !== 'all') + (S.fRole !== 'all') + ((S.cSort || 'power') !== 'power') + !!S.cOwned + !!S.cFav + !!S.cUp;
const cfEmpty = () => (S.cFav ? $t('Избранных пока нет — сердечко в карточке карты') : S.cUp ? $t('Сейчас поднимать некого') : S.cOwned ? $t('Таких открытых карт пока нет') : $t('Таких карт нет'));
// «Можно поднять»: хватает на следующую звезду (у красно-чёрной — и эссенции) или можно Преобразить — то же, что золотая
// стрелка и красная метка на карте в коллекции
const canUp = (e) => !!(e?.unlocked && ((e.starNeed && e.shards >= e.starNeed && (!e.essNeed || (S.me.essence || 0) >= e.essNeed)) || tfReady(e)));
const CF_SEARCH = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L20.5 20.5"/></svg>';
const CF_FUNNEL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5h17l-6.6 7.6v5.6l-3.8 2.2v-7.8z"/></svg>';
const CF_GALLERY = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.8"/><path d="M4 17.5l5-5 3.5 3.5 2.5-2.5 5 5"/></svg>';
const CF_EXPAND = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5"/></svg>'; // значок «развернуть» на большой карте

function cardsPage() {
  const m = S.me;
  const seen = seenSet();
  const favs = favSet();
  const q = cqNorm(S.cQuery);
  const isNew = (c) => !!(m.cards[c.id]?.unlocked && !seen.has(c.id));
  const verses = S.roster.verses.filter((v) => v.id !== 'special' || S.roster.cards.some((c) => c.verse === 'special' && m.cards[c.id]));
  let list = S.roster.cards.filter((c) => (!c.special || m.cards[c.id]) && (S.fVerse === 'all' || c.verse === S.fVerse) && (S.fRarity === 'all' || c.rarity === S.fRarity)
    && (S.fStyle === 'all' || c.style === S.fStyle) && (S.fRole === 'all' || c.role === S.fRole)
    && (!S.cOwned || m.cards[c.id]?.unlocked) && (!S.cFav || favs.has(c.id)) && (!S.cUp || canUp(m.cards[c.id])));
  const score = (c) => { const e = m.cards[c.id]; return e?.unlocked ? 2 : e?.shards ? 1 : 0; };
  const beauty = (c) => m.cards[c.id]?.stats?.beauty || 0;
  const fav = (c) => (favs.has(c.id) ? 1 : 0);
  const sort = S.cSort || 'power';
  if (sort === 'rarity') list.sort((a, b) => fav(b) - fav(a) || score(b) - score(a) || rIdx(a.rarity) - rIdx(b.rarity) || beauty(b) - beauty(a));
  else if (sort === 'new') list.sort((a, b) => fav(b) - fav(a) || isNew(b) - isNew(a) || score(b) - score(a) || rIdx(a.rarity) - rIdx(b.rarity));
  else list.sort((a, b) => fav(b) - fav(a) || score(b) - score(a) || beauty(b) - beauty(a) || rIdx(a.rarity) - rIdx(b.rarity));
  const owned = S.roster.cards.filter((c) => !c.special && m.cards[c.id]?.unlocked).length;
  const total = S.roster.cards.filter((c) => !c.special).length;
  const one = S.fVerse !== 'all' && !!S.VERSES[S.fVerse]; // выбран один верс: над картами его шапка, заголовка раздела нет
  const shown = list.filter((c) => cqHit(c, q)).length;
  const nf = cfCount();
  const ring = (id, name, have, all, color, icon) => {
    const p = all ? have / all : 0;
    return `<button class="vr ${S.fVerse === id ? 'on' : ''} ${all && have === all ? 'full' : ''}" data-a="fVerse" data-v="${id}" style="--vc:${color};--p:${p.toFixed(3)}">
      <span class="vr-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="19"/><circle class="val" cx="22" cy="22" r="19"/></svg><i>${icon}</i></span>
      <b>${esc(name)}</b><small>${have}/${all}</small></button>`;
  };
  // у «Особых» считаются сами особые карты (Основательница), у версов — без них: иначе у «Особых» было 0/0
  const vstat = (vid) => { const cs = verseCards(vid); return [cs.filter((c) => m.cards[c.id]?.unlocked).length, cs.length]; };
  return `
    <div class="hs-wrap"><div class="vr-row">${ring('all', $t('Все'), owned, total, '#ec8fff', VICON('all'))}${verses.map((v) => { const [h, t] = vstat(v.id); return ring(v.id, v.short || v.name, h, t || h, v.color, VICON(v.id)); }).join('')}</div>${HS_ARROWS}</div>
    <div class="cf-bar">
      <label class="cf-search">${CF_SEARCH}<input type="search" data-cq enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="${$t('Поиск по имени')}" aria-label="${$t('Поиск по имени')}" value="${esc(S.cQuery || '')}"><button class="cf-x" type="button" data-a="cqClear" aria-label="${$t('Очистить поиск')}" ${S.cQuery ? '' : 'hidden'}>${ICON.close}</button></label>
      <button class="cf-btn ${nf ? 'on' : ''}" data-a="cfOpen">${CF_FUNNEL}<span>${$t('Фильтр')}</span>${nf ? `<b>${nf}</b>` : ''}</button>
      <button class="cv-size" data-a="cfGallery" aria-label="${$t('Галерея артов')}">${CF_GALLERY}</button>
      <button class="cv-size" data-a="cCompact" aria-label="${S.cCompact ? $t('Крупные карты') : $t('Мелкие карты')}">${S.cCompact ? ICON_GRID3 : ICON_GRID4}</button>
    </div>
    ${one ? verseHead(S.fVerse) : ''}
    <div class="own-empty" ${shown ? 'hidden' : ''}>${q && list.length ? $t('Никого не нашлось') : cfEmpty()}</div>
    <div class="cv-list${q ? ' searching' : ''}${one ? ' one' : ''}">${(() => {
      // разделы по версам (порядок как в составе), внутри — выбранный порядок; свёрнутые запоминаются, но их карты на странице
      // лежат (спрятаны стилем) — поиск показывает их без перерисовки
      const closed = cvClosed();
      const cell = (c) => `<div class="${isNew(c) ? 'is-new' : ''}" data-a="card" data-id="${c.id}"${cqHit(c, q) ? '' : ' hidden'}>${cardHtml(c.id, { album: true, noVerse: true, fav: favs.has(c.id) })}${isNew(c) ? $t('<span class="new-tag">новая</span>') : ''}</div>`;
      return verses.map((v) => {
        const cs = list.filter((c) => c.verse === v.id);
        if (!cs.length) return '';
        const [h, t] = vstat(v.id);
        const shut = closed.has(v.id) && !one;
        const head = one ? '' : `<button class="cv-head" data-a="cvToggle" data-v="${v.id}" aria-expanded="${!shut}"><i class="cv-ic">${VICON(v.id)}</i><b>${esc(v.name)}</b><small>${h}/${t || h}</small>${t && h === t && v.id !== 'special' ? $t('<span class="vp-badge">Знаток</span>') : ''}<i class="cv-chev" aria-hidden="true"></i></button>`;
        return `<section class="cv-sec ${shut ? 'closed' : ''}" style="--vc:${v.color}"${cs.some((c) => cqHit(c, q)) ? '' : ' hidden'}>
          ${head}<div class="grid album-grid ${S.cCompact ? 'compact' : ''}">${cs.map(cell).join('')}</div>
        </section>`;
      }).join('');
    })()}</div>`;
}
// Поиск в коллекции — на месте (16.11.2026): карты и разделы прячутся атрибутом hidden, страница не перерисовывается —
// иначе поле ввода пересоздалось бы посреди набора и телефон убрал бы клавиатуру
function cardSearch(value) {
  S.cQuery = value;
  const box = $('#content .cv-list');
  if (!box) return;
  const q = cqNorm(value);
  box.classList.toggle('searching', !!q);
  let shown = 0, total = 0;
  for (const sec of box.querySelectorAll('.cv-sec')) {
    let n = 0;
    for (const cell of sec.querySelectorAll('.album-grid > [data-id]')) {
      const ok = cqHit(S.CARDS[cell.dataset.id], q);
      cell.hidden = !ok;
      n += ok;
      total++;
    }
    sec.hidden = !n;
    shown += n;
  }
  const empty = $('#content .own-empty');
  if (empty) { empty.hidden = shown > 0; empty.textContent = q && total ? $t('Никого не нашлось') : cfEmpty(); }
  $('#content .cf-x')?.toggleAttribute('hidden', !value);
  liveSoon();
}
document.addEventListener('input', (e) => { if (e.target.matches?.('input[data-cq]')) cardSearch(e.target.value); });
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('input[data-cq]')) e.target.blur(); }); // «Найти» на клавиатуре — убрать её
// лист «Фильтр»: те же переключатели, что были рядами над картами; меняется на месте (openSheet с тем же заголовком)
function cfSheetHtml() {
  const m = S.me, seen = seenSet(), sort = S.cSort || 'power';
  const newN = S.roster.cards.filter((c) => m.cards[c.id]?.unlocked && !seen.has(c.id)).length;
  const upN = S.roster.cards.filter((c) => canUp(m.cards[c.id])).length;
  // редкость, стиль и роль — фишки без «Все» (16.11.2026): повторное нажатие снимает выбор, «Сбросить» — всё разом; так ряд
  // помещается в одну строку (с «Все» «Common», «Милая» и «Бунтарка» переносились по одной)
  const chip = (on, a, extra, text) => `<button class="${on ? 'on' : ''}" data-a="${a}" aria-pressed="${on}" ${extra}>${text}</button>`;
  // стиль и роль — те же значки, что на метках карточки тянки (как фильтр в выборе тянки для команды, только со значками)
  const icRow = (a, cur, items) => `<div class="tabs rar-tabs cf-ic">${items.map(([k, ic, t]) => chip(cur === k, a, `data-v="${k}"`, `${ic}${esc(t)}`)).join('')}</div>`;
  return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Фильтр')}</h2>
    <div class="cf-sheet">
      <div class="cf-sec"><small>${$t('Редкость')}</small><div class="tabs rar-tabs">${RARITY_ORDER.map((r) => chip(S.fRarity === r, 'fRarity', `data-v="${r}" style="${S.fRarity === r ? '' : `color:var(--r-${r})`}"`, S.roster.rarity[r].label)).join('')}</div></div>
      <div class="cf-sec"><small>${$t('Стиль')}</small>${icRow('fStyle', S.fStyle, Object.entries(S.roster.styles).map(([k, s]) => [k, STYLE_IC(k), s.label]))}</div>
      <div class="cf-sec"><small>${$t('Роль')}</small>${icRow('fRole', S.fRole, Object.entries(S.roster.roles).map(([k, r]) => [k, ICI(ROLE_IC[k] || `role-${k}`), r.label]))}</div>
      <div class="cf-sec"><small>${$t('Порядок')}</small><div class="sort-chips">${[['power', $t('Сила')], ['rarity', $t('Редкость')], ['new', `${$t('Новые{0}', newN ? ` · ${newN}` : '')}`]].map(([k, t]) => `<button class="${sort === k ? 'on' : ''} ${k === 'new' && newN ? 'has' : ''}" data-a="cSort" data-s="${k}">${t}</button>`).join('')}</div></div>
      <div class="cf-sec"><small>${$t('Показать')}</small><div class="sort-chips">
        <button class="own-chip ${S.cOwned ? 'on' : ''}" data-a="cOwned" aria-pressed="${!!S.cOwned}">${$t('{0}Открытые', S.cOwned ? CHECK_SVG : '')}</button>
        <button class="own-chip ${S.cFav ? 'on' : ''}" data-a="cFav" aria-pressed="${!!S.cFav}">${S.cFav ? CHECK_SVG : ''}${$t('Избранные')}</button>
        <button class="own-chip ${S.cUp ? 'on' : ''} ${upN ? 'has-up' : ''}" data-a="cUp" aria-pressed="${!!S.cUp}">${S.cUp ? CHECK_SVG : ''}${$t('Можно поднять')}${upN ? ` · ${upN}` : ''}</button></div></div>
      <div class="btns cf-btns"><button class="btn" data-a="cfReset" ${cfCount() ? '' : 'disabled'}>${$t('Сбросить')}</button><button class="btn primary" data-a="closeSheet">${$t('Готово')}</button></div>
    </div>`;
}
const cfRefresh = () => { if ($('#overlay .cf-sheet')) openSheet(cfSheetHtml()); };

// Перетаскивание в составе: держи карту и тяни на другой слот — поменяются местами (капитан остаётся капитаном).
// Короткое нажатие по-прежнему открывает выбор тянки на слот.
const DRAG = { on: null };
document.addEventListener('pointerdown', (ev) => {
  const slot = ev.target.closest?.('.tm-stage .tm-slot');
  if (!slot || ev.button > 0 || !slot.querySelector('.card')) return; // пустое место черновика не тянется
  if (slot.closest('[data-pv]') || PV.snap) return; // уезжающая страница листания (ещё видна, уже не главная) и доезд — не до перетаскивания
  const slots = [...slot.parentNode.querySelectorAll('.tm-slot')];
  DRAG.on = { slot, from: slots.indexOf(slot), x: ev.clientX, y: ev.clientY, ghost: null, over: null, id: ev.pointerId };
});
document.addEventListener('pointermove', (ev) => {
  const d = DRAG.on;
  if (!d || ev.pointerId !== d.id) return;
  if (!d.ghost) {
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) return;
    const r = d.slot.querySelector('.card').getBoundingClientRect();
    d.ghost = d.slot.querySelector('.card').cloneNode(true);
    d.ghost.classList.add('drag-ghost');
    Object.assign(d.ghost.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
    d.dx = d.x - r.left; d.dy = d.y - r.top;
    document.body.append(d.ghost);
    d.slot.classList.add('drag-from');
    haptic('light');
  }
  d.ghost.style.transform = `translate(${ev.clientX - d.x}px, ${ev.clientY - d.y}px) rotate(-4deg) scale(1.06)`;
  const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.tm-stage .tm-slot');
  if (under !== d.over) { d.over?.classList.remove('drag-over'); d.over = under && under !== d.slot ? under : null; d.over?.classList.add('drag-over'); }
});
const dragEnd = async (ev) => {
  const d = DRAG.on;
  if (!d || ev.pointerId !== d.id) return;
  DRAG.on = null;
  if (!d.ghost) return;
  d.over?.classList.remove('drag-over');
  DRAG.justDragged = Date.now(); // клик после перетаскивания не должен открывать выбор тянки
  if (!d.over || ev.type === 'pointercancel') { d.ghost.remove(); d.slot.classList.remove('drag-from'); return; }
  const to = [...d.over.parentNode.querySelectorAll('.tm-slot')].indexOf(d.over);
  const t = tmTeam();
  const ids = t.ids.slice();
  [ids[d.from], ids[to]] = [ids[to], ids[d.from]];
  haptic('soft');
  if (t === S.tmDraft) { // черновик пустого слота: места меняются на экране, сохраняется он целиком (draftSave)
    const before = teamSnap(), cid = d.slot.querySelector('.card')?.dataset.cid;
    if (cid) before.set(cid, d.ghost.getBoundingClientRect());
    t.ids = ids; d.ghost.remove(); d.slot.classList.remove('drag-from');
    render(); teamFlip(before);
    return;
  }
  // карта стоит там, где её отпустили, пока сервер сохраняет; потом обе едут на новые места (teamFlip, разбор «Команды»):
  // отпущенная — с места отпускания, вторая — со своего слота. Не сохранилось — отпущенная едет обратно
  try { await saveTeam(ids, t.captain); } finally {
    const before = teamSnap(), cid = d.slot.querySelector('.card')?.dataset.cid;
    if (cid) before.set(cid, d.ghost.getBoundingClientRect());
    d.ghost.remove(); d.slot.classList.remove('drag-from');
    render();
    teamFlip(before);
  }
};
document.addEventListener('pointerup', dragEnd);
document.addEventListener('pointercancel', dragEnd);
document.addEventListener('click', (ev) => { if (DRAG.justDragged && Date.now() - DRAG.justDragged < 400 && ev.target.closest?.('.tm-stage')) { ev.stopPropagation(); ev.preventDefault(); } }, true);

const ICON_GRID3 = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 4h5v7H3zM9.5 4h5v7h-5zM16 4h5v7h-5zM3 13h5v7H3zM9.5 13h5v7h-5zM16 13h5v7h-5z"/></svg>';
const ICON_GRID4 = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 4h4v5H2zM7.3 4h4v5h-4zM12.7 4h4v5h-4zM18 4h4v5h-4zM2 10.5h4v5H2zM7.3 10.5h4v5h-4zM12.7 10.5h4v5h-4zM18 10.5h4v5h-4zM2 17h4v4H2zM7.3 17h4v4h-4zM12.7 17h4v4h-4zM18 17h4v4h-4z"/></svg>';
function cvClosed() {
  if (S.cvClosed) return S.cvClosed;
  let list = [];
  try { list = JSON.parse(localStorage.getItem(`uwuCv:${S.me.id}`) || '[]'); } catch {}
  return (S.cvClosed = new Set(list));
}

// Карты верса в коллекции: у «Особых» — сами особые карты, у остальных — без особых (их нет в крутках).
const verseCards = (vid) => S.roster.cards.filter((c) => c.verse === vid && (vid === 'special' || !c.special));

// Шапка выбранного верса над картами: баннер, прогресс и награда за полный сбор (титул «Знаток»).
// У «Особых» титула нет (checkVerseDone на сервере их пропускает) — вместо награды строка, откуда они, и без союза.
function verseHead(id) {
  const v = S.VERSES[id];
  const m = S.me;
  const special = id === 'special';
  const cs = verseCards(id);
  const have = cs.filter((c) => m.cards[c.id]?.unlocked).length;
  const full = have === cs.length;
  const art = `<img class="vs-art" src="/banners/${esc(id)}.webp?v=2" alt="" width="1280" height="720" decoding="async">`;
  // шкала из сегментов — по одному на тянку, открытые светятся цветом своей редкости
  const segs = cs.map((c) => `<i class="${m.cards[c.id]?.unlocked ? 'on' : ''}" style="--rc:var(--r-${c.rarity})"></i>`).join('');
  const rar = RARITY_ORDER.slice().reverse().map((r) => {
    const all = cs.filter((c) => c.rarity === r);
    if (!all.length) return '';
    const got = all.filter((c) => m.cards[c.id]?.unlocked).length;
    return `<span class="vh-r ${got === all.length ? 'full' : ''}" style="--rc:var(--r-${r})" title="${esc(S.roster.rarity[r].label)}"><i></i>${got}/${all.length}</span>`;
  }).join('');
  const B = S.roster.battle || {};
  const u3 = Math.round((B.union3 || 0) * 100), u5 = Math.round((B.union5 || 0) * 100);
  // награда «Знаток» и союз верса — метками внутри шапки (16.11.2026, разбор коллекции: шапка, награда и строка союза
  // отдельными панелями занимали 77% первого экрана, первая карта начиналась на 651 px)
  const pills = special
    ? `<span class="vh-pill">${IC('crown-tiara')}${$t('Не выпадают в крутках · Основательница — за 25 друзей')}</span>`
    : `<span class="vh-pill gold${full ? ' done' : ''}" title="${$t('Знаток {0}', esc(v.name))}">${RW(full ? 'medal' : 'chest-3')}${full ? $t('Знаток — твой') : $t('Знаток — ещё {0}', cs.length - have)}</span>${u3 ? `<span class="vh-pill" title="${$t('Союз верса в команде:')} 3 ${$t('тянки —')} +${u3}%, 5 — +${u5}% ${$t('ко всему')}"><img src="/visuals/profile/friends-medal.webp" alt="">${$t('Союз')} <b>3</b> <em>+${u3}%</em> · <b>5</b> <em>+${u5}%</em></span>` : ''}`;
  return `<div class="vs-hero vh2" style="--vc:${v.color}">${art}
      <div class="vs-copy"><div class="vh-top"><i class="vs-ic vh-medal">${VICON(id)}</i><div><small class="vh-kick">${$t('Верс')}</small><b class="vh-name">${esc(v.name)}</b></div></div>
        <div class="vh-segs">${segs}</div>
        <div class="vh-row"><span class="vh-count"><b>${have}</b>/${cs.length}</span>${rar}</div>
        <div class="vh-pills">${pills}</div></div></div>`;
}

// ---------- слоты команд (server: progress.js setSlot / setMainSlot) ----------
// Пять составов: основной — с ним идёшь на арену (S.me.team); остальные — под правила Испытаний.
// Экран команды правит открытый слот (S.teamSlot); старый сервер без слотов — всегда основная команда.
const hasSlots = () => Array.isArray(S.me?.slots);
const mainSlot = () => S.me?.mainSlot ?? 0;
const openSlot = () => (hasSlots() ? S.teamSlot ?? mainSlot() : 0);
function curTeam() {
  if (!hasSlots() || openSlot() === mainSlot()) return S.me.team;
  return S.me.slots[openSlot()] || null;
}
async function saveTeam(ids, captain) {
  const cur = openSlot(), was = hasSlots() ? S.me.slots?.[cur] : null, fresh = hasSlots() && cur !== mainSlot() && (!was || was.ok === false);
  const r = await (!hasSlots() || cur === mainSlot() ? api('team', { ids, captain }) : api('team/slot', { slot: cur, ids, captain }));
  tmHintOff(); // команду уже меняли — подсказка «Нажми на тянку…» больше не нужна
  if (fresh) await toMain(cur); // собранный из пустого слот — сразу основная (выбранный слот и есть основная)
  return r;
}
// Выбранный слот — сразу основная (19.11.2026, хозяин игры: «чтоб когда выбирал просто любой слот своих команд она сразу
// становилась основной а кнопку сделать основной убрать»): экран меняется сразу, запрос team/main — следом; запросы идут по
// очереди — при быстрых нажатиях на сервере остаётся последний выбранный. Пустой и битый слот (ok: false) основной не станет.
let mainQ = Promise.resolve();
function toMain(i) {
  const t = hasSlots() ? S.me.slots?.[i] : null;
  if (!t || t.ok === false || i === mainSlot()) return mainQ;
  S.me.mainSlot = i; S.me.team = { ids: [...t.ids], captain: t.captain };
  if (t.power) S.me.power = t.power;
  const p = S.me.power;
  mainQ = mainQ.then(() => api('team/main', { slot: i }).then(() => { if (S.me.power !== p) render(); },
    () => api('me').catch(() => null).then(() => render()))); // отказ — экран по серверу
  return mainQ;
}
const STYLE_MANY = { elegant: $t('Элегантные'), bold: $t('Дерзкие'), cute: $t('Милые') };
// Имя слота — по составу: так сразу видно, под какое правило он годится
function slotName(t, i) {
  if (i === mainSlot()) return $t('Основная');
  if (!t) return $t('Пусто');
  const st = new Set(t.ids.map((id) => S.CARDS[id]?.style));
  if (st.size === 1) return STYLE_MANY[[...st][0]] || `${$t('Команда {0}', i + 1)}`;
  if (t.ids.every((id) => S.CARDS[id]?.rarity !== 'mythic')) return $t('Без Mythic');
  return `${$t('Команда {0}', i + 1)}`;
}
// Сборка в слот: сильнейшая, под правило (стиль или без Mythic) или копия основной
const TEAM_BUILDS = [['best', $t('Сильнейшая')], ['cute', $t('Милые')], ['bold', $t('Дерзкие')], ['elegant', $t('Элегантные')], ['noMythic', $t('Без Mythic')], ['copy', $t('Копия основной')]];
// min — для стиля: тянок стиля в команде не меньше min, остальные любые (печать Бездны «Не меньше 2 …», 05.12.2026); без него — все пять
// Сборки стиля на странице команд, пока идёт Бездна, — под её печать: сколько тянок стиля она просит (roster.abyss.sealMin);
// без Бездны (Испытания) и у старого сервера — все пять
const styleMin = (k) => (S.me?.abyss?.on && STYLE_MANY[k] ? S.roster?.abyss?.sealMin?.[k] ?? 5 : 5);
function buildFor(kind, min = 5) {
  if (kind === 'copy') return { ids: [...S.me.team.ids], captain: S.me.team.captain };
  const fits = kind === 'noMythic' ? (id) => S.CARDS[id]?.rarity !== 'mythic' : STYLE_MANY[kind] ? (id) => S.CARDS[id]?.style === kind : () => true;
  return STYLE_MANY[kind] && min < 5 ? quotaTeam(fits, min) : bestTeam(fits);
}
// счёт команды для сборок: Красота × союз верса (3 — +8%, 5 — +15%); капитан — с лучшей аурой (выше редкость), при равенстве — сильнее
const teamScore = (team) => {
  const cnt = {}; team.forEach((x) => { cnt[x.v] = (cnt[x.v] || 0) + 1; });
  const top = Math.max(...Object.values(cnt));
  return team.reduce((n, x) => n + x.b, 0) * (1 + (top >= 5 ? 0.15 : top >= 3 ? 0.08 : 0));
};
const teamCap = (team) => {
  const aura = (x) => (S.roster.auras[S.CARDS[x.id].rarity] ? 10 - rIdx(S.CARDS[x.id].rarity) : 0);
  return team.slice().sort((a, b) => aura(b) - aura(a) || b.b - a.b)[0].id;
};

// «Собрать сильнейшую»: пять самых сильных по Красоте, но если союз верса (3 — +8%, 5 — +15%) даёт больше — берём его.
// На подиум — трое сильнейших, капитан — с лучшей аурой (выше редкость), при равенстве — сильнее.
function bestTeam(fits = () => true) {
  const own = Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && S.CARDS[id] && fits(id)).map(([id, e]) => ({ id, b: e.stats?.beauty || 0, v: S.CARDS[id].verse }));
  if (own.length < 5) return null;
  own.sort((a, b) => b.b - a.b);
  const score = teamScore;
  let best = own.slice(0, 5), bestS = score(best);
  for (const v of new Set(own.map((x) => x.v))) {
    const mine = own.filter((x) => x.v === v);
    for (const k of [3, 5]) {
      if (mine.length < k) continue;
      const pick = mine.slice(0, k);
      const team = [...pick, ...own.filter((x) => !pick.includes(x)).slice(0, 5 - k)];
      const sc = score(team);
      if (sc > bestS) { best = team; bestS = sc; }
    }
  }
  best.sort((a, b) => b.b - a.b);
  return { ids: best.map((x) => x.id), captain: teamCap(best) };
}

// Сильнейшая команда, где не меньше min тянок подходят под fits, остальные места — любые (печать Бездны «Не меньше 2 …»,
// 05.12.2026). Перебор точный: для каждого верса — сколько тянок взять из четырёх кучек (этот верс или нет × подходит или нет),
// из кучки — сильнейшие; счёт — teamScore. Не хватает подходящих — null
function quotaTeam(fits, min) {
  const own = Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && S.CARDS[id])
    .map(([id, e]) => ({ id, b: e.stats?.beauty || 0, v: S.CARDS[id].verse, f: !!fits(id) })).sort((a, b) => b.b - a.b);
  if (own.length < 5 || own.filter((x) => x.f).length < min) return null;
  let best = null, bestS = -1;
  for (const v of new Set(own.map((x) => x.v))) {
    const piles = [own.filter((x) => x.v === v && x.f), own.filter((x) => x.v === v && !x.f), own.filter((x) => x.v !== v && x.f), own.filter((x) => x.v !== v && !x.f)];
    for (let a = 0; a <= 5; a++) for (let b = 0; a + b <= 5; b++) for (let c = 0; a + b + c <= 5; c++) {
      const n = [a, b, c, 5 - a - b - c];
      if (a + c < min || n.some((k, i) => k > piles[i].length)) continue;
      const team = n.flatMap((k, i) => piles[i].slice(0, k)), sc = teamScore(team);
      if (sc > bestS) { best = team; bestS = sc; }
    }
  }
  best.sort((a, b) => b.b - a.b);
  return { ids: best.map((x) => x.id), captain: teamCap(best) };
}

// «Собрать под тему дня» (разбор «Команды» 17.11.2026, п. 12): тянки стиля темы — сколько есть, до пяти, сильнейшие;
// остальные места — сильнейшие из прочих; капитан — как у «Сильнейшей». Сила такой команды бывает ниже — зато в бою у
// тянок темы +N% Шарма (сила тему не считает)
function themeBuild() {
  const st = S.me.theme?.style;
  if (!st) return null;
  const own = Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && S.CARDS[id]).map(([id, e]) => ({ id, b: e.stats?.beauty || 0 }))
    .sort((a, b) => b.b - a.b);
  if (own.length < 5) return null;
  const th = own.filter((x) => S.CARDS[x.id].style === st).slice(0, 5);
  if (!th.length) return null;
  const team = [...th, ...own.filter((x) => S.CARDS[x.id].style !== st).slice(0, 5 - th.length)].sort((a, b) => b.b - a.b);
  const aura = (x) => (S.roster.auras[S.CARDS[x.id].rarity] ? 10 - rIdx(S.CARDS[x.id].rarity) : 0);
  const cap = team.slice().sort((a, b) => aura(b) - aura(a) || b.b - a.b)[0];
  return { ids: team.map((x) => x.id), captain: cap.id, n: th.length };
}
const sameTeam = (a, b) => a.ids.every((id, i) => b.ids[i] === id) && a.captain === b.captain;

// ---------- Испытания (фаза 3, server/game/trials.js) ----------
// Плашка под «В бой»: босс дня (злодей одного из версов; в коде и ответах сервера — по-прежнему queen), его правило
// и энергия — 3 победы с наградой в день.
const STEP_R = ['I', 'II', 'III', 'IV', 'V'];
const DAYS = [$t('Пн'), $t('Вт'), $t('Ср'), $t('Чт'), $t('Пт'), $t('Сб'), $t('Вс')];
// 16.11.2026 (хозяин игры: «давай это окошко оформим получше чтоб не было текста с переносом и чтобы она красивее была»):
// плитка на арене — арт босса справа, уходящий в фон плитки, слева «Испытания», имя босса крупно тушью и «босс дня», внизу
// молнии побед. Правило дня с плитки снято — в половину ширины оно не влезало и обрезалось многоточием; полностью оно в листе.
function trialsPlate(m) {
  const t = m.trials;
  if (!t || !S.CARDS[t.queen]) return ''; // старый сервер
  const c = S.CARDS[t.queen];
  const art = (c.art?.img ? `<img class="qt-art" src="${artSrc(c)}" alt="" loading="lazy" decoding="async">` : '') + '<i class="qt-shade" aria-hidden="true"></i>';
  // закрытая плитка — две короткие строки: «откроются на острове» и название острова крупно, как имя босса (03.12.2026, хозяин
  // игры прислал снимок с «исправь»: подпись «откроются на острове «Пляжный»» одной строкой в плитку не влезала — с 16.11.2026
  // подпись плитки не переносится, и край плитки резал её на «Пляж»)
  if (!t.open) {
    return `<div class="panel qt-plate ux-qt locked">${art}<div class="qt-txt"><small class="qt-k">${$t('Испытания')}</small>
      <small class="qt-sub">${$t('откроются на острове')}</small><b class="qt-boss">${esc(S.roster.islands[1]?.name || $t('Пляжный'))}</b></div></div>`;
  }
  const pips = Array.from({ length: t.max }, (_, k) => `<i class="${k < t.left ? 'on' : ''}">${ICON.bolt}</i>`).join('');
  // под именем — ближайшая цель (третий разбор листа, п. 10): всё взято — «на сегодня всё»; ступень с первой победой — её
  // бонус эссенции; открыта V и осколок Mythic недели не взят — он; иначе «босс дня». Сервер без этих полей — «босс дня»
  const kind = t.left <= 0 ? 'done' : t.lossesLeft === 0 ? 'out' : t.firstWin ? 'goal' : t.mythic ? 'goal mythic' : '';
  const goal = kind === 'done' ? $t('на сегодня всё') : kind === 'out' ? $t('попытки кончились')
    : t.firstWin ? `${$t('{0} ступень:', STEP_R[t.firstWin.n - 1])} ${ICON.essence}+${t.firstWin.essence}`
      : t.mythic ? $t('осколок Mythic недели') : c.boss ? $t('босс дня') : $t('королева дня');
  return `<div class="panel qt-plate ux-qt" data-a="trialsOpen" role="button">${art}
    <div class="qt-txt"><small class="qt-k">${$t('Испытания')}</small><b class="qt-boss">${esc(c.name)}</b><small class="qt-sub ${kind}">${goal}</small></div>
    <div class="qt-en"><span class="qt-pips">${pips}</span><small>${t.lossesLeft === 0 && t.left > 0 ? $t('снова в 00:00') : `${t.left} / ${t.max}`}</small></div>
  </div>`;
}
// Подходит ли тянка под правило дня («Только Милые», «Без Mythic»)
const trialFits = (rule, id) => (rule.kind === 'only' ? S.CARDS[id]?.style === rule.style : rule.kind === 'noMythic' ? S.CARDS[id]?.rarity !== 'mythic' : true);
const trialRestricted = (rule) => rule.kind === 'only' || rule.kind === 'noMythic';
// правило дня меткой в карточке босса — коротко («сократил формулировки»); полный текст сервера — в подсказке метки.
// Две строки: что меняется и кому («Надпись «Крит +15% обеим» выглядит немного неоднозначно — лучше явно указать, кому и к
// чему применяется бонус», 16.11.2026): «обеим» читалось и как «двум тянкам», и как «обеим командам»
const RULE_SHORT = {
  crit: (r) => [$t('Шанс крита +{0}%', Math.round((r.bonus || 0) * 100)), $t('для твоей команды и босса')],
  energy: () => [$t('+1 Вдохновение в ход'), $t('для твоей команды и босса')],
  heal2: () => [$t('Лечение Муз ×2'), $t('для твоей команды и босса')],
  skillCost: () => [$t('Цена навыков +1 Вдохн.'), $t('только для твоей команды')],
  only: (r) => [r.text, $t('в твоей команде')],
  noMythic: (r) => [r.text, $t('в твоей команде')],
};
const ruleShort = (rule) => (RULE_SHORT[rule.kind] ? RULE_SHORT[rule.kind](rule) : [rule.text, '']);
// Навыки босса в листе Испытаний — строки, полное описание по нажатию (16.11.2026, разбор экрана: «Навыки босса — 5/10 … огромный
// блок с описаниями, который занимает почти четверть видимой области … заменил бы его на три интерактивные строки … Нажатие
// раскрывает полную механику, включая проценты, условия и эффекты»). Строка — <details>: открывается сама, лист не
// перерисовывается. В строке значок, название и коротко суть; раскрыта — полный текст сервера (проценты, условия). Четвёртая
// строка, тише, — как он ходит (раньше мелкий текст под навыками): ничего не потерялось.
const MOVE_SHORT = {
  cage: () => $t('режет весь подиум'),
  tsukuyomi: () => $t('Смущение сильнейшей'),
  mirage: () => $t('удар по нему мимо'),
  shrine: () => $t('⅕ Харизмы каждой'),
  regen: () => $t('лечит себя'),
  rumbling: () => $t('бьёт всех и запас'),
  gun: (m) => $t('{0} выстрелов', m.shots || 5),
  adapt: () => $t('привыкает к стилю'),
  death: () => $t('добивает раненых'),
};
const SKILL_SHORT = { star: () => $t('мощный удар по одной'), rebel: () => $t('удар и Смущение цели'), icon: () => $t('провокация и щит'), muse: () => $t('лечение и Вдохновение') };
const ABL_CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Команда в листе Испытаний (16.11.2026, разбор экрана: «Команда — 7/10. Здесь не хватает ощущения, что игрок собрал боевой
// отряд. Сейчас команда представлена буквами в кружках … показывать миниатюры портретов пяти персонажей, их редкость и основную
// характеристику. Основную команду обозначить маленькой золотой короной, а не большой розовой плашкой. Также я бы добавил
// индикатор готовности»): пять мини-карт (рамка редкости, Красота, у капитана корона), ряд слотов — только если собрано больше
// одного состава (выбранный — сиреневой рамкой, основной — маленькой золотой короной), внизу «Команда готова» и сила
const TEAM_OK = '<svg viewBox="0 0 24 24"><path d="M12 3 20 6v6c0 4-4.7 7.4-8 9-3.3-1.6-8-5-8-9V6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m8.6 12.1 2.4 2.4 4.4-4.9" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const STEP_LOCK = '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const EN_REFRESH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12a7 7 0 1 1-2.05-4.95M19 4.5V8h-3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Третий разбор листа (16.11.2026, хозяин игры выбрал все 12 пунктов, п. 9): сверху блока — «Как победить» (совет босса)
// строкой с проводницей; навыки — свёрнутым блоком «Навыки босса» с тремя значками. При первой встрече с боссом блок раскрыт,
// дальше свёрнут (localStorage uwuBossSeen). Решение — одно на открытие листа (S.trialAbl): перерисовка листа (выбор ступени,
// слота) его не сворачивает, а раскрыл/свернул сам — запоминается (обработчик toggle ниже). «Как он ходит» — тихий текст в конце.
const BOSS_SEEN = 'uwuBossSeen';
function bossAblOpen(id) {
  if (S.trialAbl?.id === id) return S.trialAbl.open;
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(BOSS_SEEN) || '{}') || {}; } catch {}
  const open = !seen[id];
  if (open) { seen[id] = 1; try { localStorage.setItem(BOSS_SEEN, JSON.stringify(seen)); } catch {} }
  S.trialAbl = { id, open };
  return open;
}
document.addEventListener('toggle', (e) => { if (e.target?.classList?.contains('qt-abs') && S.trialAbl) S.trialAbl.open = e.target.open; }, true);
function bossAbilities(q, boss) {
  const R = S.roster, mv = q.move || {}, sk = R.skills[q.role];
  const row = (cls, ic, name, sub, body) => `<details class="qt-ab ${cls}"><summary><i class="qt-ab-ic" aria-hidden="true">${ic}</i><span class="qt-ab-t"><b>${name}</b><small>${sub}</small></span><i class="qt-ab-chev">${ABL_CHEV}</i></summary><div class="qt-ab-d">${body}</div></details>`;
  const moveSub = [mv.every ? $t('раз в {0} {1}', mv.every, pl(mv.every, 'ход', 'хода', 'ходов')) : '', MOVE_SHORT[mv.kind] ? MOVE_SHORT[mv.kind](mv) : ''].filter(Boolean).join(' · ');
  const style = R.styles[q.style]?.label || '';
  const skIc = ROLE_IC[q.role] ? IC(ROLE_IC[q.role]) : ROLE_ICONS[q.role] || '';
  // как ходит босс и чем кончается бой — тихим текстом в конце навыков (правило победы раньше стояло мелким текстом в самом низу листа)
  const how = `${boss ? $t('Он один против твоей пятёрки и действует, пока хватает Вдохновения — несколько раз за ход. Смущение отнимает у него одно действие, а в ход приёма — срывает его.')
    : $t('Она одна против твоей пятёрки и действует, пока хватает Вдохновения — несколько раз за ход. Смущение отнимает у неё одно действие, а в ход приёма — срывает его.')}
    ${$t('Победа — когда у {0} кончилась Харизма. Жюри нет: на всё 8 твоих ходов. Трофеи не меняются.', boss ? $t('босса') : $t('королевы'))}`;
  return `<div class="qt-abl">
    ${q.tip ? `<div class="qt-how"><img class="qt-how-ava" src="/visuals/icons/guide-avatar.webp?v=1" alt="" width="160" height="160" decoding="async"><span><b>${$t('Как победить')}</b>${esc(q.tip)}</span></div>` : ''}
    <details class="qt-abs"${bossAblOpen(q.id) ? ' open' : ''}><summary><b class="qt-sk-h">${boss ? $t('Навыки босса') : $t('Навыки королевы')}</b><span class="qt-abs-ics" aria-hidden="true"><i>${IC('boss-move')}</i>${sk ? `<i>${skIc}</i>` : ''}${q.style ? `<i>${IC(`style-${q.style}`)}</i>` : ''}</span><i class="qt-ab-chev">${ABL_CHEV}</i></summary>
      ${row('sig', IC('boss-move'), esc(mv.name || ''), moveSub, esc(mv.text || ''))}
      ${sk ? row('sk', skIc, esc(sk.name), SKILL_SHORT[q.role] ? SKILL_SHORT[q.role]() : '', $t('{0} · {1} Вдохн., перезарядка {2} х.', esc(sk.text), sk.cost, sk.cd)) : ''}
      ${row('pose', q.style ? IC(`style-${q.style}`) : '', $t('Позировать'), $t('удар по одной тянке · 1 Вдохн.'), boss ? $t('Обычный удар его стилем («{0}»): по одной тянке, 1 Вдохновение.', esc(style)) : $t('Обычный удар её стилем («{0}»): по одной тянке, 1 Вдохновение.', esc(style)))}
      <p class="qt-how2">${how}</p>
    </details>
  </div>`;
}
// Правило дня — цвет по смыслу (п. 7): обеим сторонам — сиреневый, против тебя (дороже навыки, ограничение команды) — красный
const RULE_TONE = { crit: 'both', energy: 'both', heal2: 'both', skillCost: 'bad', only: 'bad', noMythic: 'bad' };
const ruleChip = (rule) => {
  const [what, whom] = ruleShort(rule);
  return `<span class="qt-rule ${RULE_TONE[rule.kind] || 'both'}" title="${esc(rule.text)}"><b>${esc(what)}</b>${whom ? `<small>${esc(whom)}</small>` : ''}</span>`;
};
// стиль босса и кто бьёт его сильнее (п. 3): «Дерзкая · сильнее бьют Элегантные»
const styleBeater = (st) => Object.keys(S.roster.styles).find((s) => S.roster.styles[s].beats === st);
const CHECK_SVG2 = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2 8.8-9.4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Сила команды как на сервере: Красота (с весом надетых вещей) × союз верса
function teamPowerOf(ids) {
  const B = S.roster.battle, cnt = {};
  let sum = 0;
  for (const id of ids) { const e = S.me.cards[id]; sum += (e?.stats?.beauty || 0) * itm.weight(e?.it); const v = S.CARDS[id]?.verse; cnt[v] = (cnt[v] || 0) + 1; }
  const top = Math.max(0, ...Object.values(cnt));
  return Math.round(sum * (1 + (top >= 5 ? B.union5 : top >= 3 ? B.union3 : 0)));
}
// Команда на Испытание — из слота команд. По умолчанию: выбранный на этом экране, иначе тот, что брал под это
// правило в прошлый раз (сервер помнит), иначе основная, если подходит, иначе первый подходящий.
function trialPick(v) {
  const rule = v.queen.rule;
  const slots = hasSlots() ? S.me.slots : [S.me.team];
  const ok = slots.map((t) => !!t && t.ok !== false && t.ids.length === 5 && t.ids.every((id) => trialFits(rule, id)));
  let sel = S.trialSlot ?? null;
  if (sel === null || !ok[sel]) sel = v.slot !== null && v.slot !== undefined && ok[v.slot] ? v.slot : ok[mainSlot()] ? mainSlot() : ok.findIndex(Boolean);
  if (sel < 0) sel = null;
  return { slots, ok, sel, team: sel === null ? null : slots[sel] };
}
// под какую сборку правило дня: «Только Милые» — Милые, «Без Mythic» — без Mythic, остальные — сильнейшая
const ruleBuild = (rule) => (rule.kind === 'only' ? rule.style : rule.kind === 'noMythic' ? 'noMythic' : 'best');
async function openTrials() {
  S.trials = await api('trials');
  S.trialAbl = null; S.trialPeek = null; S.trialStep = null; // новое открытие — свежий выбор: советуемая ступень, навыки по знакомству
  fx.bossIntroWarm?.(S.trials?.queen?.id); // заставка босса дня — грузить заранее, пока игрок выбирает ступень
  stageLoad(bossStageOf(S.trials?.queen?.id)); // и его арену
  renderTrials();
}
function renderTrials() {
  const v = S.trials, R = S.roster;
  if (!v) return;
  const q = v.queen, c = S.CARDS[q.id];
  const pick = trialPick(v);
  const team = pick.team;
  const myPower = team ? (pick.sel === mainSlot() ? S.me.power : team.power || teamPowerOf(team.ids)) : 0;
  const boss = !!q.boss;
  const toNext = fmtLeft(nextMskMidnight() - now()); // до 00:00 МСК: новый босс, победы с наградой и попытки
  // боссы идут по кругу (сервер присылает их начиная с сегодняшнего, x.in — через сколько дней); у королев была неделя.
  // Третий разбор, п. 8: под кружком — «сегодня», «завтра», дальше день недели по Москве (даты читались хуже), нажатие —
  // каким будет этот босс: правило, стиль, приём и совет (сервер с 16.11.2026 шлёт их в week у всех), чтобы собрать команду заранее
  const dayOf = (x, k) => {
    if (x.in === undefined) return DAYS[k];
    if (x.in < 2) return x.in ? $t('завтра') : $t('сегодня');
    return DAYS[(new Date(now() + 3 * 3600e3 + x.in * 86400e3).getUTCDay() + 6) % 7];
  };
  const peek = S.trialPeek ?? null;
  const week = v.week.map((x, k) => `<span class="${(x.in ?? (k === v.day ? 0 : 1)) === 0 ? 'on' : ''}${peek === k ? ' pk' : ''}" data-a="trialPeek" data-k="${k}" role="button" aria-label="${esc(x.name)}"><i style="--vc:${S.VERSES[x.verse]?.color || '#888'}">${avatarHtml(x.id)}</i>${dayOf(x, k)}</span>`).join('');
  const px = peek !== null ? v.week[peek] : null;
  const peekHtml = px ? `<div class="qt-peek" style="--vc:${S.VERSES[px.verse]?.color || '#888'}">
      <i class="qt-peek-a">${avatarHtml(px.id)}</i>
      <div class="grow"><small>${dayOf(px, peek)}${px.in > 1 ? ` · ${$t('через {0} {1}', px.in, pl(px.in, 'день', 'дня', 'дней'))}` : ''}</small><b>${esc(px.name)}</b>
        ${px.style ? `<span class="qt-meta">${esc(px.verseName || '')}${px.role ? ` · ${esc(R.roles[px.role]?.label || '')}` : ''}</span><span class="qt-sty">${IC(`style-${px.style}`)}<span><b>${esc(R.styles[px.style]?.label || '')}</b>${styleBeater(px.style) ? `<small>${$t('сильнее бьют {0}', STYLE_MANY[styleBeater(px.style)] || '')}</small>` : ''}</span></span>` : ''}
        ${px.rule ? ruleChip(px.rule) : ''}
        ${px.move ? `<span class="qt-peek-mv">${IC('boss-move')}<span><b>${esc(px.move.name)}</b>${px.move.text ? ` — ${esc(px.move.text)}` : ''}</span></span>` : ''}
        ${px.tip ? `<span class="qt-peek-tip">${esc(px.tip)}</span>` : ''}</div>
      <button class="qt-peek-x" data-a="trialPeek" data-k="${peek}" aria-label="${$t('Закрыть')}">${ICON.close}</button></div>` : '';
  const pips = Array.from({ length: v.energy.max }, (_, k) => `<i class="${k < v.energy.left ? 'on' : ''}">${ICON.bolt}</i>`).join('');
  // поражений в день — не больше v.losses.max (с 11.11.2026; у старого сервера предела нет)
  const lossLeft = v.losses ? v.losses.left : Infinity;
  const canGo = v.energy.left > 0 && lossLeft > 0;
  // Энергия — плашка с тремя крупными зарядами и временем до обновления (16.11.2026, разбор экрана: «Энергия 3/3 — 6/10. Сейчас это
  // три розовых кружочка и мелкая текстовая подпись. Я бы сделал горизонтальный блок с тремя крупными зарядами и таймером
  // обновления. А объяснение, что поражение можно пережить ещё пять раз, убрал бы в подсказку»). Плашка — <details>: нажатие
  // раскрывает объяснение. Кончились попытки — это видно сразу, розовым, не только в подсказке. Время до 00:00 МСК — на момент
  // открытия листа, без тикающего таймера (лист перерисовывается после каждого боя)
  // таймер — значок обновления и «через 21 ч 33 мин»: со словом «обновится» строка на 360 px переносилась посреди времени.
  // Третий разбор, п. 5: «Энергия» читалась как попытки, а тратится только победой — теперь «Победы с наградой» (как «Победы
  // дня» на арене); отсчёт — только когда что-то потрачено; сколько ещё можно проиграть — строкой, а не только под «?»
  const enIn = `<span class="qt-en-in">${EN_REFRESH}${$t('через {0}', toNext)}</span>`;
  const enAtt = !v.losses ? '' : lossLeft > 0 ? `<span class="qt-en-att">${$t('поражений в запасе: {0}', lossLeft)}</span>` : `<span class="qt-en-out">${$t('попытки кончились')}</span>`;
  const enSub = [v.energy.left < v.energy.max || lossLeft <= 0 ? enIn : '', enAtt].filter(Boolean).join('<i class="qt-dot" aria-hidden="true">·</i>');
  const enNote = !v.losses ? $t('Заряд тратится только на победу. Всё обновится в 00:00 МСК.')
    : lossLeft > 0 ? $t('Заряд тратится только на победу. Проиграть можно ещё {0} из {1} раз. Всё обновится в 00:00 МСК.', lossLeft, v.losses.max)
      : $t('Поражений на сегодня больше нет — попытки кончились. Всё обновится в 00:00 МСК.');
  const shard = (r) => `${ICON.shardOf(`var(--r-${r})`)}${esc(R.rarity[r].label)}`;
  // Этапы (16.11.2026, разбор экрана: «Этапы боя — 7/10. Самое важное здесь — сделать разницу между этапами очевидной … Этап I —
  // обычный, спокойный фиолетовый. Этап II — более насыщенная рамка. Этап III — золотые акценты … Этапы IV–V — затемнённые
  // карточки с замком и конкретным условием разблокировки. Кнопки «В бой» можно сделать чуть шире, а текст наград — крупнее»):
  // у карточки этапа класс t1…t5 — цвет растёт со сложностью; закрытый — тёмный, с замком справа и «Победи на III, чтобы
  // открыть»; первая победа — золотой меткой с эссенцией. Сила этапа зелёная, если команда сильнее, красная — если слабее
  // (её сила — в строке «Команда готова» выше)
  // Третий разбор, пп. 1–2: ступень выбирается нажатием на строку, а «В бой» одна — в полосе внизу листа (её видно сразу).
  // По умолчанию выбрана советуемая: самая высокая открытая ступень, где команда не слабее босса (нет такой — первая).
  // Справа в строке — сила босса и насколько ты сильнее или слабее его; у пройденных — галочка у номера
  const openSteps = v.steps.filter((st) => st.open);
  const fits = team ? openSteps.filter((st) => myPower >= st.power) : [];
  const rec = (fits.length ? fits[fits.length - 1] : openSteps[0])?.n ?? 1;
  const sel = openSteps.some((st) => st.n === S.trialStep) ? S.trialStep : rec;
  const rwOf = (st) => `<span>${ICON.essence}${st.reward.essence}</span><span>${ICON.sparkN(st.reward.iskry)}${st.reward.iskry}</span><span>${shard(st.reward.shard)}</span>${!boss && st.queenShard && !q.shardDone ? `<span class="qt-qs">${$t('её осколок')}</span>` : ''}`;
  const steps = v.steps.map((st) => {
    if (!st.open) {
      return `<div class="qt-step t${st.n} lock"><b class="n">${STEP_R[st.n - 1]}</b><div class="grow"><span class="qt-st-h">${$t('Победи на {0}, чтобы открыть', STEP_R[st.n - 2])}</span><small>${rwOf(st)}</small></div><i class="qt-lock" aria-hidden="true">${STEP_LOCK}</i></div>`;
    }
    const ok = !team || myPower >= st.power;
    const pct = team ? Math.round((myPower / st.power - 1) * 100) : 0;
    const diff = !team ? '' : pct === 0 ? $t('силы равны') : $t('ты {0}', `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`);
    return `<div class="qt-step t${st.n}${st.n === sel ? ' sel' : ''}${st.firstDone ? ' done' : ' first'}" data-a="trialSel" data-n="${st.n}" role="radio" aria-checked="${st.n === sel}">
      <b class="n">${STEP_R[st.n - 1]}${st.firstDone ? `<i class="qt-ok" title="${$t('пройдена')}">${CHECK_SVG2}</i>` : ''}</b>
      <div class="grow"><span class="qt-st-h"><span>${$t('{0} {1} ур.', boss ? $t('Босс') : $t('Королева'), st.level)}</span>${st.n === rec ? `<em class="qt-rec">${$t('советуем')}</em>` : ''}</span>
        <small>${rwOf(st)}${st.firstDone ? '' : `<span class="qt-first">${$t('Первая победа')}<em>${ICON.essence}+${st.first}</em></span>`}</small></div>
      <span class="qt-vs ${ok ? 'ok' : 'bad'}"><small>${$t('сила')}</small><b>${fmt(st.power)}</b>${diff ? `<i>${diff}</i>` : ''}</span></div>`;
  }).join('');
  // п. 4: осколок Mythic недели — целью над ступенями, с лицами Mythic верса босса (раньше — бледная строка в закрытой V)
  const v5 = v.steps[v.steps.length - 1];
  const vMyth = boss ? (R.cards || []).filter((x) => x.verse === q.verse && x.rarity === 'mythic').map((x) => x.id) : [];
  const weekGoal = boss && v5?.queenShard ? `<div class="qt-wk${q.shardDone ? ' done' : ''}">
      <span class="qt-wk-f" aria-hidden="true">${vMyth.slice(0, 3).map((id) => `<i>${avatarHtml(id)}</i>`).join('') || IC('mythic-heart')}</span>
      <span class="qt-wk-t"><b>${$t('Осколок Mythic недели')}</b><small>${q.shardDone ? $t('взят — новый с понедельника') : v5.open ? $t('за первую победу на V на этой неделе') : $t('откроется на V ступени')}</small></span>
      <em class="qt-wk-m">${q.shardDone ? CHECK_SVG2 : IC('mythic-heart')}</em></div>` : '';
  // п. 1: полоса с «В бой» закреплена внизу листа (как кнопки прокачки в карточке тянки — .ux-dock): выбранная ступень, её
  // награда и первая победа; нельзя в бой — почему и когда снова
  const selStep = v.steps.find((st) => st.n === sel) || v.steps[0];
  const why = v.energy.left <= 0 ? $t('Победы с наградой на сегодня взяты') : lossLeft <= 0 ? $t('Попытки на сегодня кончились') : !team ? $t('Нужна команда под правило дня') : '';
  const dock = `<div class="ux-dock qt-dock">
      <div class="qt-dock-i">${why ? `<b>${why}</b><small>${team ? $t('новый босс через {0}', toNext) : $t('собери её в «Командах»')}</small>`
        : `<b>${$t('Ступень {0}', STEP_R[sel - 1])}${sel === rec ? `<em class="qt-rec">${$t('советуем')}</em>` : ''}</b><small>${rwOf(selStep)}${selStep.firstDone ? '' : `<span class="qt-dock-fw">${ICON.essence}+${selStep.first}</span>`}</small>`}</div>
      <button class="btn primary ux-slash ux-hot qt-go2" data-a="trialGo" data-n="${sel}" ${why ? 'disabled' : ''}><span>${$t('В бой')}</span></button></div>`;
  // п. 12: на сегодня всё — победы с наградой взяты или кончились попытки: сразу под рядом боссов, с завтрашним боссом
  const tm = v.week?.[1];
  const finP = canGo ? '' : `<div class="qt-fin">
      <div class="qt-fin-h"><b>${$t('На сегодня всё')}</b><small>${v.energy.left <= 0 ? $t('все {0} {1} с наградой взяты', v.energy.max, pl(v.energy.max, 'победа', 'победы', 'побед')) : $t('попытки на сегодня кончились')}<i class="qt-dot" aria-hidden="true">·</i>${$t('новый босс через {0}', toNext)}</small></div>
      ${tm ? `<div class="qt-fin-n" data-a="trialPeek" data-k="1" role="button"><i style="--vc:${S.VERSES[tm.verse]?.color || '#888'}">${avatarHtml(tm.id)}</i><span><small>${$t('Завтра')}</small><b>${esc(tm.name)}</b>${tm.rule ? `<em>${esc(ruleShort(tm.rule)[0])}</em>` : ''}</span><i class="qt-ab-chev">${ABL_CHEV}</i></div>` : ''}
    </div>`;
  const restricted = trialRestricted(q.rule);
  // Карточка босса (16.11.2026, разбор экрана: «сейчас слишком много текста справа от персонажа, и сам босс теряется … Цель:
  // пользователь сначала видит опасного босса, затем его способности»): арт крупнее, редкость и уровни ступеней — бейджами,
  // правило дня и бонус верса — короткими метками (полный текст — в подсказке), совет про стиль боя — отдельной строкой ниже
  // (третий разбор, п. 6: бейдж «ур. 5–70» снят — уровни видны в ступенях; число и слово редкости на карте босса прячет стиль)
  // команда — из слотов: что подходит под правило, то и можно выбрать; не подходит ничего — собрать в свободный слот
  const noTeam = (() => {
    if (team) return '';
    const kind = ruleBuild(q.rule), label = STYLE_MANY[kind] || (kind === 'noMythic' ? $t('Без Mythic') : $t('Сильнейшая'));
    const bt = buildFor(kind), free = hasSlots() ? S.me.slots.findIndex((t) => !t) : -1;
    if (!bt) return `<div class="qt-noteam">${$t('Для правила «{0}» нужно пять подходящих тянок — пока их меньше.', esc(q.rule.text))}</div>`;
    if (free < 0) return `<div class="qt-noteam">${$t('Ни одна команда не подходит под «{0}», а свободных слотов нет. Освободи слот или пересобери его в «Командах».', esc(q.rule.text))}</div>`;
    return `<div class="qt-noteam">${$t('Ни одна команда не подходит под «{0}».', esc(q.rule.text))}<button class="btn primary" data-a="trialBuild" data-k="${kind}" data-i="${free}">${$t('Собрать «{0}» в слот {1}', label, free + 1)}</button></div>`;
  })();
  // энергия и команда — одна панель («Энергия + команда в одной панели»): строка энергии сверху, под ней команда
  const energyRow = `<details class="qt-en2${lossLeft > 0 ? '' : ' out'}"><summary><span class="qt-chg">${pips}</span><span class="qt-en-t"><b>${$t('Победы с наградой {0}/{1}', v.energy.left, v.energy.max)}</b><small>${enSub}</small></span><i class="qt-abh-i" aria-hidden="true">?</i></summary><div class="qt-ab-d">${enNote}</div></details>`;
  // портреты пятёрки — квадратами с кольцом цвета редкости и Красотой (мини-карты 2:3 были вдвое выше: «сократить высоту экрана»)
  // Третий разбор, п. 3: у портрета — значок её стиля и метка, насколько сильнее или слабее она бьёт босса: её стиль бьёт его стиль —
  // ×styleAdv, его бьёт её — ×styleDis, из его верса — ещё ×(1 + бонус верса) (как в бою: bossMult и styleAdv в battle.js)
  const B = R.battle || {};
  const beats = (a, b) => !!a && R.styles[a]?.beats === b;
  const multOf = (id) => {
    const s = S.CARDS[id]?.style;
    return (beats(s, q.style) ? B.styleAdv || 1.25 : beats(q.style, s) ? B.styleDis || 0.8 : 1) * (q.verseBonus && S.CARDS[id]?.verse === q.verse ? 1 + q.verseBonus : 1);
  };
  const portrait = (id) => {
    const c0 = S.CARDS[id]; if (!c0) return '';
    const own = S.me.cards[id], d = Math.round((multOf(id) - 1) * 100);
    return `<span class="qt-por" style="--rc:var(--r-${c0.rarity})" title="${esc(c0.name)} · ${esc(R.rarity[c0.rarity].label)}">${id === team.captain ? `<i class="qt-por-cap">${ICON.crown}</i>` : ''}<i class="qt-por-a">${avatarHtml(id)}</i>${c0.style ? `<i class="qt-por-s">${IC(`style-${c0.style}`)}</i>` : ''}${d ? `<em class="qt-por-t ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}%</em>` : ''}<b>${fmt(own?.stats?.beauty ?? c0.base.beauty)}</b></span>`;
  };
  // под портретами — проверка по боссу: сколько тянок стиля, который бьёт его сильнее; сколько из его верса (бонус переехал сюда из
  // карточки босса); у привыкающего к стилю (adapt) — сколько разных стилей
  const beater = styleBeater(q.style);
  const nOf = (f) => (team ? team.ids.filter(f).length : 0);
  const nStyles = team ? new Set(team.ids.map((id) => S.CARDS[id]?.style).filter(Boolean)).size : 0;
  const checks = !team ? '' : [
    beater ? `<span class="qt-ck${nOf((id) => S.CARDS[id]?.style === beater) ? ' ok' : ''}" title="${$t('бьют его на +{0}%', Math.round(((B.styleAdv || 1.25) - 1) * 100))}">${IC(`style-${beater}`)}${$t('{0}: {1} из 5', STYLE_MANY[beater] || '', nOf((id) => S.CARDS[id]?.style === beater))}</span>` : '',
    q.verseBonus ? `<span class="qt-ck${nOf((id) => S.CARDS[id]?.verse === q.verse) ? ' ok' : ''}" title="${$t('Тянки из «{0}» бьют его на +{1}%', esc(q.verseName), Math.round(q.verseBonus * 100))}">${VICON(q.verse)}${$t('«{0}»: {1} из 5', esc(S.VERSES[q.verse]?.short || q.verseName), nOf((id) => S.CARDS[id]?.verse === q.verse))}</span>` : '',
    q.move?.kind === 'adapt' ? `<span class="qt-ck${nStyles >= 3 ? ' ok' : nStyles === 2 ? ' mid' : ''}">${$t('стилей: {0} из 3', nStyles)}</span>` : '',
  ].filter(Boolean).join('');
  const teamRow = `<div class="qt-team">${energyRow}
      <div class="qt-team-h${team ? ' ok' : ''}">${team ? `<i class="qt-ready-ic" aria-hidden="true">${IC('team-ok')}</i><b>${$t('Команда готова')}</b><span class="qt-pow">${fmt(myPower)}${IC('beauty')}</span>` : `<b>${$t('Команда')}</b>`}<button class="btn qt-edit" data-a="trialTeams" data-i="${pick.sel ?? ''}">${$t('Команды')}</button></div>
      ${restricted ? `<small class="qt-rule-n">${$t('правило: {0}', esc(q.rule.text))}</small>` : ''}
      ${hasSlots() && pick.slots.filter(Boolean).length > 1 ? `<div class="hs-wrap mid"><div class="qt-slots">${pick.slots.map((t, i) => (t ? `<button class="qt-sl ${i === pick.sel ? 'on' : ''} ${pick.ok[i] ? '' : 'no'}" data-a="trialSlot" data-i="${i}" ${pick.ok[i] ? '' : 'disabled'}>
          <b>${i === mainSlot() ? `${ICON.crown}` : ''}${esc(slotName(t, i))}</b><small>${pick.ok[i] ? `${$t('сила {0}', fmt(i === mainSlot() ? S.me.power : t.power))}` : $t('не подходит')}</small></button>` : '')).join('')}</div>${HS_ARROWS}</div>` : ''}
      ${team ? `<div class="qt-pors">${team.ids.map(portrait).join('')}</div>${checks ? `<div class="qt-cks">${checks}</div>` : ''}` : noTeam}
    </div>`;
  // Заголовок (хозяин игры: «надпись испытания новый босс каждый день сделай побольше покрасивее и лучше»): «Испытания» крупно
  // шрифтом названий с контуром тушью и косым розовым штрихом, под ним плашка с календарём: «Новый босс каждый день» и сколько
  // до смены. Карточка босса (п. 3, 6, 7): без дублей (уровни — в ступенях), стиль босса и кто бьёт его сильнее, правило дня в
  // цвете по смыслу; бонус верса — в панели команды, совет — «Как победить» в навыках
  const sty = R.styles[q.style];
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
    <div class="qt-head"><h2>${$t('Испытания')}</h2><span class="qt-hsub">${IC('calendar')}<span><b>${boss ? $t('Новый босс каждый день') : [$t('понедельник'), $t('вторник'), $t('среда'), $t('четверг'), $t('пятница'), $t('суббота'), $t('воскресенье')][v.day]}</b><small>${$t('смена через {0}', toNext)}</small></span></span></div>
    <div class="qt-week">${week}</div>
    ${peekHtml}
    ${finP}
    <div class="qt-queen">
      <div class="qt-qcard">${cardHtml(q.id, { preview: true, noVerse: true, big: true })}<i class="qt-cr">${BOSS_CROWN}</i></div>
      <div class="grow"><small>${boss ? $t('Босс дня') : $t('Королева дня')}</small><b>${esc(q.name)}</b>
        <span class="qt-badges"><em class="qt-bd rar" style="--rc:var(--r-${q.rarity})">${esc(R.rarity[q.rarity].label)}</em></span>
        <span class="qt-meta">${esc(q.verseName)} · ${esc(R.roles[q.role].label)}</span>
        ${sty ? `<span class="qt-sty">${IC(`style-${q.style}`)}<span><b>${esc(sty.label)}</b>${beater ? `<small>${$t('сильнее бьют {0}', STYLE_MANY[beater] || '')}</small>` : ''}</span></span>` : ''}
        ${ruleChip(q.rule)}</div>
    </div>
    ${bossAbilities(q, boss)}
    ${teamRow}
    <div class="qt-stp"><div class="qt-stp-h"><b>${$t('Этапы и награды')}</b><small>${$t('выбери ступень — «В бой» внизу')}</small></div>
      ${weekGoal}
      <div class="qt-steps" role="radiogroup">${steps}</div></div>
    ${dock}`, c?.verse && VERSE_ICONS[c.verse] ? c.verse : 'special');
  $('#overlay .sheet')?.classList.add('qt-sh'); // крестик и кнопки листа — по 40+ px (п. 11)
  hsRestore(); // ряд слотов: на прежнее место, выбранный — в поле зрения
  tut.refresh?.();
}
async function startTrial(step) {
  const pick = trialPick(S.trials);
  if (!pick.team) return;
  const body = hasSlots() ? { step, slot: pick.sel } : { step };
  S.lastTrial = body;
  closeSheet();
  const b = await api('trials/start', body);
  render();
  openBattle(b, true);
}

// ---------- «Команда» по разбору 16.11.2026 (хозяин игры выбрал «1 2 3 4 5 6 8 9 10 11 12 13») ----------
// Сила состава — как на сервере (user.js teamPower): сумма Красоты × (1 + союз верса: 3 из верса — union3, 5 — union5).
// Ею считаются прирост «Собрать сильнейшую», разница в выборе тянки на место и окно «Сила команды».
// Вес надетых вещей входит в силу, как на сервере (cards.js itemWeight): до 20.11.2026 здесь считалось без вещей — в окне
// «Сила команды» выходило 4 440 при 4 890 на кнопке, прирост «Собрать сильнейшую» и разница в выборе тянки тоже были без них
// (вещи пришли с веткой test, окно — с нашей). raw — Красота без вещей, items — прибавка вещей
function teamCalc(ids) {
  const cnt = {};
  let sum = 0, raw = 0;
  for (const id of ids) {
    const c = S.CARDS[id]; if (!c) continue;
    cnt[c.verse] = (cnt[c.verse] || 0) + 1;
    const e = S.me.cards[id], bt = e?.stats?.beauty || 0;
    raw += bt; sum += bt * itm.weight(e?.it);
  }
  const [verse, n] = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  const b = S.roster.battle || {};
  const union = n >= 5 ? (b.union5 ?? 0.15) : n >= 3 ? (b.union3 ?? 0.08) : 0;
  return { sum, raw, items: Math.round(sum - raw), union, verse, n, power: Math.round(sum * (1 + union)) };
}
const pctS = (x) => `${Math.round(x * 100)}%`;
// аура капитана коротко — фишкой над сценой: «+10% Шарма Дерзким», у Mythic — «+10% всей команде»
const STYLE_DAT = { elegant: $t('Элегантным'), bold: $t('Дерзким'), cute: $t('Милым') };
function auraShort(capId) {
  const c = S.CARDS[capId], a = c && S.roster.auras?.[c.rarity];
  if (!a) return '';
  return a.scope === 'style' ? `${$t('+{0} Шарма {1}', pctS(a.pct), STYLE_DAT[c.style] || '')}` : `${$t('+{0} всей команде', pctS(a.pct))}`;
}
// роли в составе: в бою решают они (Звезда — сильный удар, Икона — щит и провокация, Муза — лечение и Вдохновение,
// Бунтарка — Смущение). Предупреждение — одно, о самой нужной из недостающих
const ROLE_ORDER = ['star', 'icon', 'muse', 'rebel'];
const ROLE_NO = { muse: $t('Нет Музы'), icon: $t('Нет Иконы'), star: $t('Нет Звезды'), rebel: $t('Нет Бунтарки') };
const ROLE_GAP = { muse: $t('Нет Музы — лечить и снимать Смущение некому'), icon: $t('Нет Иконы — прикрыть щитом некому'),
  star: $t('Нет Звезды — сильного удара по одной цели нет'), rebel: $t('Нет Бунтарки — сбивать ходы соперницы некому') };
const roleGap = (ids) => { const have = new Set(ids.map((id) => S.CARDS[id]?.role)); return ['muse', 'icon', 'star', 'rebel'].find((r) => !have.has(r)) || ''; };
const TM_SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M12 3.5L7.5 8M12 3.5L16.5 8M5 13v5.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V13"/></svg>';
// подсказка «Нажми на тянку…» — пока игрок ни разу не поменял команду или не закрыл её крестиком (обучение говорит то же)
const tmHintKey = () => `uwuTmHint:${S.me.id}`;
const tmHintOn = () => { try { return localStorage.getItem(tmHintKey()) !== '1'; } catch { return false; } };
const tmHintOff = () => { try { localStorage.setItem(tmHintKey(), '1'); } catch {} };

// «Сила команды» — по нажатию на силу: из чего она складывается
function teamPowerSheet() {
  const t = curTeam();
  if (!t) return;
  const k = teamCalc(t.ids);
  // итог — то же число, что на кнопке (его считает сервер по неокруглённой Красоте: с суммой чисел на картах расходится
  // на 1–2); у несохранённого состава серверного числа нет — тогда своё
  const cur = openSlot(), shown = cur === mainSlot() ? S.me.power : (S.me.slots?.[cur]?.power || 0);
  const total = shown && Math.abs(shown - k.power) <= 3 ? shown : k.power;
  const rows = t.ids.map((id) => `<div class="tp-row"><span>${esc(S.CARDS[id].name)}</span><b>${fmt(S.me.cards[id]?.stats?.beauty || 0)}</b></div>`).join('');
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Сила команды')}</h2>
    <div class="tp-list">${rows}
      <div class="tp-row sum"><span>${$t('Красота')}</span><b>${fmt(k.raw)}</b></div>
      ${k.items > 0 ? `<div class="tp-row uni"><span>${$t('Вещи')}</span><b>+${fmt(k.items)}</b></div>` : ''}
      <div class="tp-row uni ${k.union ? '' : 'off'}"><span>${k.union ? `${$t('Союз «{0}»: {1} из верса', esc(S.VERSES[k.verse].name), k.n)}` : $t('Союза нет: нужно 3 из одного верса')}</span><b>${k.union ? `+${pctS(k.union)}` : '—'}</b></div>
      <div class="tp-row tot"><span>${$t('Сила')}</span><b>${fmt(total)}</b></div></div>
    <p class="small muted tp-note">${$t('Аура капитана и стили в силу не входят — они работают в бою.')}</p>`);
}

// «Собрать сильнейшую» — сначала что изменится: сила «было → станет», кто уйдёт и кто придёт; собирает кнопка «Собрать»
function teamBestSheet(kind) {
  const theme = kind === 'theme';
  const t = curTeam(), bt = theme ? themeBuild() : bestTeam();
  if (!t || !bt) return;
  const now = teamCalc(t.ids), next = teamCalc(bt.ids), dv = next.power - now.power;
  const out = t.ids.filter((id) => !bt.ids.includes(id)), inn = bt.ids.filter((id) => !t.ids.includes(id));
  const mini = (ids) => `<div class="tb-mini">${ids.map((id) => `<div>${cardHtml(id, { noVerse: true })}</div>`).join('')}</div>`;
  const pct = Math.round((S.roster.battle?.themeBonus ?? 0.15) * 100);
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${theme ? $t('Команда под тему дня') : $t('Сильнейшая команда')}</h2>
    <div class="tb-pow"><span>${fmt(now.power)}</span><i aria-hidden="true">→</i><b>${fmt(next.power)}</b>${dv ? `<em class="${dv > 0 ? 'up' : 'down'}">${dv > 0 ? '+' : '−'}${fmt(Math.abs(dv))}</em>` : ''}</div>
    ${theme ? `<p class="small muted tb-uni">${$t('«{0}»: у {1} из 5 тянок +{2}% Шарма в бою — сила этого не считает', esc(S.me.theme.name), bt.n, pct)}</p>` : ''}
    ${out.length ? `<div class="tb-sec"><small>${$t('Уйдут')}</small>${mini(out)}</div><div class="tb-sec"><small>${$t('Придут')}</small>${mini(inn)}</div>`
      : `<p class="small muted">${$t('Те же тянки — меняются места и капитан.')}</p>`}
    ${next.union ? `<p class="small muted tb-uni">${$t('Союз «{0}»: {1} из верса, +{2}', esc(S.VERSES[next.verse].name), next.n, pctS(next.union))}</p>` : ''}
    <div class="btns tb-btns"><button class="btn" data-a="closeSheet">${$t('Отмена')}</button><button class="btn primary" data-a="teamBestGo" data-k="${theme ? 'theme' : ''}">${$t('Собрать')}</button></div>`);
}

// Карты на сцене переезжают на новые места (пункт 13): снимок мест до перерисовки (по data-cid карты), после — каждая
// бывшая на сцене едет из прежнего места, новая проявляется; над силой во вкладке слота — «+N». Только transform и opacity.
function teamSnap() {
  const m = new Map();
  document.querySelectorAll('#content .tm-stage .card[data-cid]').forEach((c) => m.set(c.dataset.cid, c.getBoundingClientRect()));
  return m;
}
function teamFlip(before, gain = 0) {
  if (fx.reduced) return;
  let k = 0;
  for (const c of document.querySelectorAll('#content .tm-stage .card[data-cid]')) {
    // двигается сама карта: на её обёртке бесконечное покачивание tmFloat по transform — вторая анимация того же свойства
    // ушла бы на главный поток до конца (CLAUDE.md, «Нагрев»)
    const w = c, was = before?.get(c.dataset.cid), r = c.getBoundingClientRect();
    if (!r.width) continue;
    if (was) {
      const dx = was.left - r.left, dy = was.top - r.top, s = was.width / r.width;
      if (Math.abs(dx) + Math.abs(dy) < 2 && Math.abs(s - 1) < 0.02) continue;
      w.animate([{ transformOrigin: '0 0', transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${s.toFixed(3)})` }, { transformOrigin: '0 0', transform: 'none' }],
        { duration: 460, easing: 'cubic-bezier(.3, .8, .3, 1)' });
    } else {
      w.animate([{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: (k++) * 60, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' });
    }
  }
  if (!gain) return;
  const tab = $('#content .tm-pow > span') || $('#content .tm-sl.on') || $('#content .tm-head');
  if (!tab) return;
  const pop = document.createElement('b');
  pop.className = `tm-gainpop ${gain > 0 ? 'up' : 'down'}`;
  pop.textContent = `${gain > 0 ? '+' : '−'}${fmt(Math.abs(gain))}`;
  pop.setAttribute('aria-hidden', 'true');
  tab.append(pop);
  const a = pop.animate([{ opacity: 0, transform: 'translate(-50%, 4px)' }, { opacity: 1, transform: 'translate(-50%, -10px)', offset: 0.25 }, { opacity: 0, transform: 'translate(-50%, -22px)' }],
    { duration: 1300, easing: 'ease-out' });
  const done = () => { a.cancel(); pop.remove(); };
  a.finished.then(done, done); setTimeout(() => pop.isConnected && done(), 1500);
}

// Вкладки слотов над составом: имя по составу, сила; основной — с короной
function slotTabs() {
  if (!hasSlots()) return '';
  const cur = openSlot(), main = mainSlot();
  // пустые слоты — одной вкладкой «+ Слот» (пункт 4: четыре «Пусто · собрать» занимали ряд у всех, кто слотами не пользуется);
  // открытый пустой слот виден как прежде. Сила — только здесь (пункт 2: в заголовке она повторялась), у открытого слота
  // по нажатию — «Сила команды» (teamSlotSel), знак «?» рядом
  const firstEmpty = S.me.slots.findIndex((t, i) => !t && i !== main && i !== cur);
  const hasOpenEmpty = !S.me.slots[cur] && cur !== main;
  // листается, как ряд версов: пальцем, колесом, мышью и стрелками по краям (HS ниже)
  return `<div class="hs-wrap mid tm-hs"><div class="tm-slots" role="tablist">${S.me.slots.map((t, i) => {
    if (!t && i !== main && i !== cur) {
      return i === firstEmpty && !hasOpenEmpty ? `<button class="tm-sl add" data-a="teamSlotSel" data-i="${i}" role="tab" aria-selected="false"><span class="tm-sl-n">+</span><b>${$t('Слот')}</b><small>${$t('собрать')}</small></button>` : '';
    }
    const on = i === cur && t && t.ok !== false;
    return `<button class="tm-sl ${i === cur ? 'on' : ''} ${i === main ? 'main' : ''} ${t ? '' : 'empty'}" data-a="teamSlotSel" data-i="${i}" role="tab" aria-selected="${i === cur}"${on ? ` aria-label="${esc(slotName(t, i))}: ${$t('сила команды — из чего она')}"` : ''}>
      <span class="tm-sl-n">${i === main ? ICON.crown : i + 1}</span><b>${esc(slotName(t, i))}</b><small>${on ? (i === main ? $t('на арену') : S.me.abyss?.on ? $t('для Бездны') : $t('для Испытаний')) : t ? (t.ok === false ? $t('пересобери') : `${$t('сила {0}', fmt(i === main ? S.me.power : t.power))}`) : $t('собрать')}</small></button>`;
  }).join('')}</div>${HS_ARROWS}</div>`;
}
// «Команда», второй разбор 17.11.2026 (хозяин игры: «все пункты» из двенадцати, «фон стенда новый красивый в нашей
// стилистике» и «когда новую команду делаешь — чтоб можно было кликом по пустому месту добавлять сразу карты»).
// Наверху — сила крупно (п. 1) и тема дня (п. 2); бонусы — одной строкой словами, подробности по «Подробнее» (п. 3);
// «Нет Музы» и подсказка союза — кнопками в замену с фильтром (п. 7). Сцена — театр из Nano Banana Pro, как у «vs»
// (visuals/team-stage.webp), ниже прежней; карты подиума крупнее, запас мельче и с подписью, цифр 1-2-3 нет (п. 4, 5);
// у капитана — плашка (п. 6). Под сценой — подсказка одной строкой (п. 10), вместо погашенной кнопки — строка с галочкой
// (п. 9) и «Собрать под тему дня» (п. 12).
const stageDecor = () => `<div class="tm-bench-label"><span>${$t('Запас — выйдут вместо выбывших')}</span></div><i class="tm-beam l" aria-hidden="true"></i><i class="tm-beam r" aria-hidden="true"></i><div class="tm-petals" aria-hidden="true">${'<i></i>'.repeat(5)}</div>`;
const capTag = () => `<i class="tm-cap-tag">${$t('Капитан')}</i>`;
const themeOf = (ids) => { const st = S.me.theme?.style; return st ? ids.filter((id) => id && S.CARDS[id]?.style === st).length : 0; };
// тема дня (п. 2): плашка темы на арене ведёт сюда — здесь видно, что она даёт и сколько её тянок в команде
function themeTag(ids) {
  const th = S.me.theme;
  if (!th?.style) return '';
  const n = themeOf(ids), pct = Math.round((S.roster.battle?.themeBonus ?? 0.15) * 100);
  return `<div class="tm-theme st-${th.style}"><i class="tm-th-ic">${IC(`style-${th.style}`)}</i>
    <span><b><span>${esc(th.name)}</span><em class="${n ? '' : 'none'}" aria-label="${$t('в команде {0} из {1}', n, ids.length)}">${n}/${ids.length}</em></b><small>${$t('{0} +{1}% Шарма', esc(STYLE_DAT[th.style] || ''), pct)}</small></span></div>`;
}
function teamPage() {
  const m = S.me;
  const cur = openSlot(), isMain = cur === mainSlot();
  const t = curTeam();
  const broken = !!t && !isMain && t.ok === false; // в слоте тянка, которой больше нет (карту убрали из игры)
  if (!t || broken) return draftPage(cur, broken);
  const kc = teamCalc(t.ids), gap = roleGap(t.ids), capA = auraShort(t.captain);
  const power = isMain ? m.power : (S.me.slots?.[cur]?.power || 0);
  const shareBtn = isMain ? `<button class="tm-share" data-a="shareOverview" data-kind="team" aria-label="${$t('Поделиться командой')}">${TM_SHARE}</button>` : '';
  const vc = kc.union ? S.VERSES[kc.verse] : null;
  const pow = `<button class="tm-pow" data-a="tmPower" aria-label="${$t('Сила команды {0} — из чего она', fmt(power))}"><small>${$t('Сила команды')}</small><span><b>${fmt(power)}</b><i class="tm-q" aria-hidden="true">?</i></span></button>`;
  const sum = `<div class="tm-sum2" data-tut="bonuses">
      <span class="tm-bn cap${capA ? '' : ' off'}" title="${$t('Капитан')}"><img src="/visuals/icons/crown-tiara.webp?v=1" alt="${$t('Капитан')}"><b>${capA || $t('без ауры')}</b></span>
      <span class="tm-bn uni${vc ? '' : ' off'}"${vc ? ` style="--vc:${vc.color || '#c98bff'}" title="${$t('Союз «{0}»', esc(vc.name))}"` : ''}>${vc ? `${VICON(kc.verse)}${$t('Союз')}<b>+${pctS(kc.union)}</b>` : $t('Союза нет')}</span>
      ${gap ? `<button class="tm-bn warn" data-a="tmFix" data-fk="role" data-fv="${gap}">${ROLE_NO[gap]}<b>${$t('найти')}</b></button>` : ''}
      <button class="tm-more" data-a="tmBonus" aria-expanded="${S.tmBonus ? 'true' : 'false'}"><span>${$t('Подробнее')}</span>${ABL_CHEV}</button>
    </div>`;
  const slot = (id, i) => `<div class="tm-slot ${i < 3 ? 'pod' : 'bench'} ${id === t.captain ? 'cap' : ''}" style="--k:${i}">
      <div data-a="teamSlot" data-i="${i}">${cardHtml(id, { noVerse: true, captain: id === t.captain })}</div>${id === t.captain ? capTag() : ''}</div>`;
  // подсказка про союз верса: двое из одного верса — третья даст +8%; четверо — пятая даст +15%
  const hint = kc.n === 2 || kc.n === 4 ? `<button class="tm-hint" data-a="tmFix" data-fk="v" data-fv="${esc(kc.verse)}">${VICON(kc.verse)}<span>${$t('Добавь ещё одну из «{0}» — союз верса {1}', esc(S.VERSES[kc.verse].name), kc.n === 2 ? '+8%' : '+15%')}</span><b>${$t('найти')}</b></button>` : '';
  const bt = bestTeam(), same = !!bt && sameTeam(bt, t);
  const gain = bt && !same ? teamCalc(bt.ids).power - kc.power : 0; // сколько даст «Собрать сильнейшую»
  const best = !bt ? '' : same ? `<div class="tm-ok">${CHECK_SVG2}<span>${$t('Сильнейшая команда из твоих тянок')}</span></div>`
    : `<button class="btn primary block tm-best" data-a="teamBest"><span>${$t('Собрать сильнейшую')}</span>${gain > 0 ? `<b class="tm-gain">+${fmt(gain)}</b>` : ''}</button>`;
  // п. 12: «Сильнейшая» тему не знает (сила её не считает) — вторая кнопка ставит тянок темы, сколько их есть
  const tb = isMain ? themeBuild() : null;
  const thBtn = tb && tb.n > themeOf(t.ids) ? `<button class="btn block tm-thb" data-a="teamBest" data-k="theme"><i>${IC(`style-${m.theme.style}`)}</i><span>${$t('Собрать под тему дня')}</span><small>${$t('{0} из 5 · сила {1}', tb.n, fmt(teamCalc(tb.ids).power))}</small></button>` : '';
  const styles = { elegant: 0, bold: 0, cute: 0 };
  t.ids.forEach((id) => styles[S.CARDS[id].style]++);
  const roles = Object.fromEntries(ROLE_ORDER.map((r) => [r, t.ids.filter((id) => S.CARDS[id]?.role === r).length]));
  const cap = S.CARDS[t.captain], aura = cap && S.roster.auras[cap.rarity];
  const kv = kc.verse ? S.VERSES[kc.verse] : null;
  const pips = Array.from({ length: 5 }, (_, k) => `<i class="${k < kc.n ? 'on' : ''} ${k === 2 || k === 4 ? 'mark' : ''}"></i>`).join('');
  return `
    <div class="panel tm-panel">${abyss.backBtn()}
      ${hasSlots() ? `<div class="tm-top">${slotTabs()}${shareBtn}</div>` : `<div class="tm-head"><h3>${$t('Состав')}</h3>${shareBtn}</div>`}
      <div class="tm-hero">${pow}${isMain ? themeTag(t.ids) : ''}</div>
      ${sum}
      ${isMain ? '' : `<div class="small muted tm-note">${$t('Эта команда не основная: на арену идёт основная. Нажми на её вкладку — станет основной.')}</div>`}
      <div class="grid five tm-stage">${t.ids.map(slot).join('')}${stageDecor()}</div>
      ${tmHintOn() ? `<div class="tm-tip"><span>${$t('Нажми на тянку — заменить, перетащи — поменять местами')}</span><button class="tm-tip-x" data-a="tmHintX" aria-label="${$t('Закрыть')}">${ICON.close}</button></div>` : ''}
      ${hint}
      <div class="tm-acts2">${best}${thBtn}</div>
      ${hasSlots() && !isMain ? `<div class="tm-rule"><small>${S.me.abyss?.on ? $t('Пересобрать под печать Бездны') : $t('Пересобрать под правило Испытаний')}</small>
        <div class="tm-build">${TEAM_BUILDS.slice(1, 5).map(([k, label]) => `<button class="btn" data-a="teamBuild" data-k="${k}">${label}</button>`).join('')}</div></div>
        ` : ''}
      ${hasSlots() && S.me.slots.some((x, k) => k !== cur && x && x.ok !== false) ? `<div class="tm-acts"><button class="btn tm-clear" data-a="teamClear">${$t('Очистить слот')}</button></div>` : ''}
    </div>
    <div class="panel tm-bonus"${S.tmBonus ? '' : ' hidden'}>
      <h3>${$t('Бонусы команды')}</h3>
      <div class="tb-tile cap ${aura ? '' : 'off'}"><i class="tb-ic"><img src="/visuals/icons/crown-tiara.webp?v=1" alt=""></i><div class="grow"><small>${$t('Капитан')}</small><b>${esc(cap?.name || '—')}</b>
        <span>${aura ? esc(aura.text) : $t('Аура только у Epic и выше')}</span></div></div>
      <div class="tb-tile union ${kc.union ? '' : 'off'}" style="--vc:${kv?.color || '#8a7a96'}"><i class="tb-ic v">${(kc.verse && VICON(kc.verse)) || ''}</i><div class="grow"><small>${$t('Союз верса')}</small>
        <b>${kc.union ? `+${pctS(kc.union)} · ${esc(kv.name)}` : $t('Нет союза')}</b><div class="tb-pips">${pips}</div>
        <span>${kc.n >= 5 ? $t('Максимум: 5 из одного верса') : `${$t('3 из верса — +8%, 5 — +15%{0}', kc.verse ? ` ${$t('· сейчас {0}', kc.n)}` : '')}`}</span></div></div>
      <div class="tb-tile styles"><div class="grow"><small>${$t('Стили')}</small><div class="tb-styles">${Object.entries(styles).map(([k, n]) => `<span class="${n ? '' : 'off'}">${STYLE_IC(k)}<b>${n}</b>${esc(S.roster.styles[k].label)}</span>`).join('')}</div></div></div>
      <div class="tb-tile roles ${gap ? 'gap' : ''}"><div class="grow"><small>${$t('Роли')}</small><div class="tb-styles">${ROLE_ORDER.map((r) => `<span class="${roles[r] ? '' : 'off'}">${ICI(ROLE_IC[r] || `role-${r}`)}<b>${roles[r]}</b>${esc(S.roster.roles[r].label)}</span>`).join('')}</div>${gap ? `<span class="tb-gap">${ROLE_GAP[gap]}</span>` : ''}</div></div>
    </div>`;
}

// Пустой слот — черновик (17.11.2026, «когда новую команду делаешь — чтоб можно было кликом по пустому месту добавлять
// сразу карты»): на сцене пустые места, нажатие по месту — выбор тянки; выбранные стоят на местах, пока не наберутся все
// пять (сервер принимает только полную команду — черновик живёт в S.tmDraft), пятая встала — слот сохраняется. Сборки
// целиком (сильнейшая, под стиль, без Mythic, копия основной) — кнопками над сценой, как раньше; «Дособрать сильнейшими»
// заполняет оставшиеся места.
function tmDraft(slot) {
  if (S.tmDraft?.slot !== slot) S.tmDraft = { slot, ids: [null, null, null, null, null], captain: null, capSet: false };
  return S.tmDraft;
}
// команда, которую правит экран: открытый слот, а у пустого или пересобираемого — черновик
function tmTeam() {
  const cur = openSlot(), t = curTeam();
  return t && !(cur !== mainSlot() && t.ok === false) ? t : tmDraft(cur);
}
// капитан черновика — с лучшей аурой (выше редкость), при равенстве — сильнее; пока игрок не выбрал сам
function draftCaptain(d) {
  if (d.capSet && d.ids.includes(d.captain)) return d.captain;
  const pw = (id) => S.me.cards[id]?.stats?.beauty || 0;
  const aura = (id) => (S.roster.auras[S.CARDS[id].rarity] ? 10 - rIdx(S.CARDS[id].rarity) : 0);
  const pod = (id) => (d.ids.indexOf(id) < 3 ? 1 : 0); // при равной ауре — с подиума
  return d.ids.filter(Boolean).sort((a, b) => aura(b) - aura(a) || pod(b) - pod(a) || pw(b) - pw(a))[0] || null;
}
async function draftSave() {
  const d = S.tmDraft;
  if (!d || !d.ids.every(Boolean)) return;
  d.captain = draftCaptain(d);
  const before = teamSnap();
  try { await api('team/slot', { slot: d.slot, ids: d.ids, captain: d.captain }); } catch { render(); return; }
  S.tmDraft = null;
  if (openSlot() === d.slot) await toMain(d.slot); // выбранный слот и есть основная
  tmHintOff();
  render();
  teamFlip(before);
  rewardToast($t('Команда собрана'), '', 'toast-team');
}
function draftPage(cur, broken) {
  const d = tmDraft(cur), n = d.ids.filter(Boolean).length;
  // на каждой сборке — какая выйдет сила, без пяти подходящих тянок — погашена
  const builds = TEAM_BUILDS.map(([k, label]) => {
    const bt = buildFor(k, styleMin(k));
    return `<button class="btn ${k === 'best' ? 'primary' : ''}" data-a="teamBuild" data-k="${k}" ${bt ? '' : 'disabled'}><span>${label}</span><small>${bt ? `${$t('сила {0}', fmt(teamCalc(bt.ids).power))}` : $t('мало тянок')}</small></button>`;
  }).join('');
  const place = (id, i) => id
    ? `<div class="tm-slot ${i < 3 ? 'pod' : 'bench'} ${id === d.captain ? 'cap' : ''}" style="--k:${i}"><div data-a="teamSlot" data-i="${i}">${cardHtml(id, { noVerse: true, captain: id === d.captain })}</div>${id === d.captain ? capTag() : ''}</div>`
    : `<div class="tm-slot ${i < 3 ? 'pod' : 'bench'} empty" style="--k:${i}"><button class="tm-add" data-a="teamSlot" data-i="${i}" aria-label="${i < 3 ? `${$t('Подиум {0}: выбрать тянку', i + 1)}` : `${$t('Запас {0}: выбрать тянку', i - 2)}`}"><i aria-hidden="true">+</i><span>${$t('Выбрать')}</span></button></div>`;
  return `<div class="panel tm-panel">${abyss.backBtn()}${slotTabs()}
      <div class="tm-empty"><b>${broken ? `${$t('Слот {0} надо пересобрать', cur + 1)}` : `${$t('Слот {0} пуст', cur + 1)}`}</b><span>${broken ? $t('В нём тянка, которой больше нет в игре. Собери его заново — основная не изменится.') : $t('Собери сюда команду под правило Испытаний — основная не изменится. Потом поменяешь тянок, как в основной.')}</span>
        <div class="tm-build tm-build-pv">${builds}</div></div>
      <div class="tm-draft-bar"><span>${n ? `${$t('Выбрано {0} из 5', n)} · ${$t('сила {0}', fmt(teamCalc(d.ids).power))}` : $t('Или собери сам: нажми на пустое место')}</span>${n ? `<button class="btn tm-fill" data-a="draftFill">${$t('Дособрать сильнейшими')}</button><button class="tm-draft-x" data-a="draftReset" aria-label="${$t('Начать заново')}">${ICON.close}</button>` : ''}</div>
      <div class="grid five tm-stage tm-draft">${d.ids.map(place).join('')}${stageDecor()}</div>
    </div>`;
}

// Откуда осколки особой карты (Основательница за 25 друзей): в крутках её нет, свои осколки — только перековкой
// «2 любых Mythic → 1» у владелицы (forge.js, 16.11.2026). Строка под звездой в карточке ведёт в Кузню на её редкость.
function srcHint(c) {
  const n = S.roster.forge?.convertIn || 2;
  return `<button class="ux-src" data-a="forgeFor" data-id="${c.id}"><i>${ICON.shardOf(`var(--r-${c.rarity})`)}</i>
    <span>${$t('Её осколки — в Перековке: {0} любых {1} → 1', `<span class="nw">${n} ${pl(n, 'осколок', 'осколка', 'осколков')}</span>`, esc(S.roster.rarity[c.rarity].label))}</span><b>${$t('В кузню')}</b></button>`;
}

// «Где взять» закрытую карту — кнопками (16.11.2026, разбор коллекции; было только строкой «выпадает в крутках… и бывает
// в магазине»): баннер её верса, если он сейчас идёт, стандартный пак, Перековка на её редкость, у Mythic дня — Лавка
function whereHtml(c) {
  const v = S.VERSES[c.verse];
  const bn = bannersOf(S.me).some((b) => b.verse === c.verse);
  return `<div class="ux-where">
    ${bn ? `<button class="btn" data-a="whereBanner" data-v="${esc(c.verse)}"><img src="/banners/sm/${esc(c.verse)}.webp?v=2" alt="" width="576" height="324" decoding="async"><span>${$t('Баннер «{0}»', esc(v.short || v.name))}</span></button>` : ''}
    <button class="btn" data-a="whereStd"><span>${$t('Стандартный пак')}</span></button>
    <button class="btn" data-a="forgeFor" data-id="${esc(c.id)}"><span>${$t('Перековка')}</span></button>
    ${c.rarity === 'mythic' && S.shop?.weekly?.id === c.id ? whereShopBtn() : ''}
  </div>`;
}
const whereShopBtn = () => `<button class="btn gold" data-a="whereShop"><span>${$t('В лавке сегодня')}</span></button>`;
// Mythic дня продаётся в лавке, но лавку в этот раз не открывали — спросить её тихо и, если это она, добавить кнопку
function shopTodayCheck(id) {
  api('shop', {}, { silent: true }).then((sh) => {
    if (!sh) return;
    S.shop ||= sh;
    const box = $('#overlay .ux-where');
    if (sh.weekly?.id === id && S.lastCard === id && box && !box.querySelector('[data-a="whereShop"]')) box.insertAdjacentHTML('beforeend', whereShopBtn());
  }).catch(() => {});
}

function openCard(id) {
  S.lastCard = id;
  const c = S.CARDS[id];
  const v = S.VERSES[c.verse];
  const m = S.me;
  const e = m.cards[id];
  const R = S.roster;
  const unlocked = e?.unlocked;
  const showPuzzle = !unlocked && S.tab === 'collection' && S.colTab === 'cards';
  const st = unlocked ? e.stats : c.base;
  const skill = R.skills[c.role];
  const aura = R.auras[c.rarity];
  const ct = curTeam();
  const inTeam = !!ct?.ids.includes(id);
  const need = R.rarity[c.rarity].unlock;
  const verseIcon = VICON(c.verse);
  // Карточка по разбору «Карт» (16.11.2026, хозяин игры выбрал «1 3 4 10»): кнопки уровня и звезды — в полосе, закреплённой
  // внизу листа (dock, .ux-dock в skin.css): раньше «+1 уровень» начинался на 968 px при экране 844, и к нему листали
  // характеристики, навык, ауру и «сильнее / слабее». Сведения об уровне (lvPanel) — сразу под характеристиками, там же
  // Преображение, «все звёзды собраны», подсказка Основательницы и выбор арта. У закрытой «где взять» (lockPanel) — под картой.
  let actions = '', lvPanel = '', dock = '', lockPanel = '';
  // вещи (items.js): гнёзда по бокам от карты — у открытых Epic, Legendary и Mythic
  const gear = !!unlocked && itm.on() && itm.slotsOf(c) > 0;
  if (unlocked) {
    const capReached = e.level >= e.cap;
    // прирост Красоты линейный по уровню: множитель звёзд берём из текущей Красоты
    const rr = R.rarity[c.rarity];
    const perLvl = rr.growth * (e.stats.beauty / (rr.base + rr.growth * (e.level - 1)));
    const costs = R.levelCosts?.[c.rarity] || [];
    let afford = 0, money = m.iskry;
    for (let L = e.level; L < e.cap && costs[L - 1] !== undefined && money >= costs[L - 1]; L++) { money -= costs[L - 1]; afford++; }
    const gain = (n) => `+${Math.round(perLvl * n)}`;
    const red = e.red || 0, ess = m.essence || 0;
    const starReady = !!(e.starNeed && e.shards >= e.starNeed && (!e.essNeed || ess >= e.essNeed));
    const starsRow = Array.from({ length: 5 }, (_, k) => (k < red ? `<i class="on r"><img src="${fx.STAR_IMG.red}" alt=""></i>`
      : `<i class="${k < Math.min(5, e.stars) ? 'on' : ''}"><img src="${fx.STAR_IMG.gold}" alt=""></i>`)).join('');
    const SPK = (n) => `<img class="up-spk" src="${fx.sparkSrc(n)}" alt="">`;
    const ESS = `<i class="ess-in">${ICON.essence}</i>`;
    // На 5 звёздах вместо звезды — Преображение: до 50-го уровня показывает путь, на 50-м краснеет и ждёт нажатия.
    // После — «Звезда Преображения» с той же полоской осколков плюс эссенция.
    let starBlock;
    const tf = e.transform;
    if (tf) {
      const lvOk = e.level >= tf.level, essOk = ess >= tf.essence, iskOk = m.iskry >= tf.iskry, ready = lvOk && essOk && iskOk;
      starBlock = `<div class="tf-block ${lvOk ? 'open' : ''}">
          <div class="tf-h"><b>${lvOk ? $t('Преображение готово') : $t('Преображение')}</b>${lvOk ? '' : `<span>${$t('с {0}-го уровня · осталось {1}', tf.level, tf.level - e.level)}</span>`}</div>
          ${lvOk ? $t('<small>Первая звезда станет красно-чёрной: макс. уровень 60, Красота +5%, на карте — второй арт</small>')
            : `<div class="tf-bar"><i style="--p:${Math.min(1, e.level / tf.level).toFixed(3)}"></i></div>`}
          <div class="tf-cost"><span class="${essOk ? 'ok' : ''}">${ESS}${fmt(Math.min(ess, tf.essence))} / ${fmt(tf.essence)}</span><span class="${iskOk ? 'ok' : ''}">${SPK(tf.iskry)}${fmt(tf.iskry)}</span></div>
          ${lvOk ? `<button class="btn block tf-go" data-a="transform" data-id="${id}" ${ready ? '' : 'disabled'}>${ready ? $t('Преобразить') : !essOk ? `${$t('Не хватает {0} эссенции', fmt(tf.essence - ess))}` : $t('Не хватает искр')}</button>` : ''}
        </div>`;
    } else if (e.stars >= 10) {
      starBlock = `<div class="up-star red done"><i class="up-star-ic"><img src="${fx.STAR_IMG.red}" alt=""></i><div class="grow"><b>${$t('Все звёзды Преображения собраны')}</b><small>${$t('Карта прокачана до предела')}</small></div></div>`;
    } else {
      const title = e.starNeed ? `${red ? `${$t('Звезда Преображения {0}', red + 1)}` : `${$t('Звезда {0}', e.stars + 1)}`}${starReady ? $t(' — готова!') : ''}` : $t('Все звёзды собраны');
      // в полосе внизу — в две строки: название и сколько осколков (у красно-чёрной — и эссенции), под ними шкала.
      // Подпись «макс. уровень станет N» снята: на ней полоса была выше на строку и закрывала сведения об уровне
      starBlock = `<button class="up-star ${red ? 'red' : ''} ${starReady ? 'ready' : ''}" data-a="star" data-id="${id}" ${starReady ? '' : 'disabled'}>
          <i class="up-star-ic"><img src="${red ? fx.STAR_IMG.red : fx.STAR_IMG.gold}" alt=""></i>
          <div class="grow"><div class="us-t"><b>${title}</b>${e.starNeed ? `<small><span class="nw">${ICON.shardOf(`var(--r-${c.rarity})`)} ${e.shards} / ${e.starNeed}</span>${e.essNeed ? `<span class="nw">${ESS}${fmt(Math.min(ess, e.essNeed))} / ${fmt(e.essNeed)}</span>` : ''}</small>` : ''}</div>
            ${e.starNeed ? `<div class="up-sbar"><i style="--p:${Math.min(1, e.shards / e.starNeed).toFixed(3)}"></i></div>` : $t('<small>Карта прокачана до предела звёзд</small>')}</div>
        </button>`;
    }
    const starBtn = !tf && e.stars < 10 ? starBlock : ''; // кнопка звезды (золотой или красно-чёрной) — в полосе внизу
    const artBlock = !red ? '' : c.art2
      ? `<div class="tf-art"><b>${$t('Арт на карте')}</b><div class="seg2"><button class="${e.art === 1 ? 'on' : ''}" data-a="cardArt" data-id="${id}" data-art="1">${$t('Прежний')}</button><button class="${e.art !== 1 ? 'on' : ''}" data-a="cardArt" data-id="${id}" data-art="2">${$t('Новый')}</button></div>${firstArt() ? $t('<small>У тебя в настройках отключены 18+ арты — этот выбор видят другие игроки</small>') : ''}</div>`
      : $t('<div class="tf-art dim"><b>Арт на карте</b><small>Второго арта у этой карты пока нет — когда его загрузят, он встанет сам</small></div>');
    lvPanel = `
      <div class="up-panel">
        <div class="up-head">
          <div class="up-lv"><img src="/visuals/icons/level.webp?v=1" alt="" width="240" height="240"><b class="d${String(e.level).length}">${e.level}</b></div>
          <div class="grow"><div class="up-t"><b>${$t('Уровень {0}', e.level)}</b><span>${$t('макс. {0}', e.cap)}</span></div>
            <div class="up-lbar${red ? ' tf' : ''}" style="--p:${(e.level / e.cap).toFixed(3)}"><i></i></div>
            <div class="up-stars">${starsRow}</div>
            <small>${capReached ? (e.starNeed ? $t('Макс. уровень — нужна следующая звезда') : $t('Максимальный уровень')) : `${$t('Следующий уровень: {0}{1}', SPK(e.nextCost), fmt(e.nextCost))}`}</small></div>
        </div>
        ${starBtn ? '' : starBlock}
        ${c.special && e.starNeed && !tf ? srcHint(c) : ''}
        ${artBlock}
        ${m.admin ? admLevelHtml(id, e) : ''}
      </div>`;
    dock = `
      <div class="ux-dock">
        <div class="up-btns">
          <button class="up-b main" data-a="lvl" data-id="${id}" data-n="1" ${capReached || m.iskry < e.nextCost ? 'disabled' : ''}><b>${$t('+1 уровень')}</b><span>${capReached ? '—' : `${SPK(e.nextCost)}${fmt(e.nextCost)}`}</span>${capReached ? '' : `<em>${$t('Красота {0}', gain(1))}</em>`}</button>
          <button class="up-b" data-a="lvl" data-id="${id}" data-n="10" ${capReached ? 'disabled' : ''}><b>+10</b><span>${$t('уровней')}</span>${capReached || !afford ? '' : `<em>${gain(Math.min(10, afford))}</em>`}</button>
          <button class="up-b" data-a="lvl" data-id="${id}" data-n="100" ${capReached ? 'disabled' : ''}><b>${$t('Макс')}</b><span>${$t('на все')}</span>${capReached || !afford ? '' : `<em>${gain(afford)}</em>`}</button>
        </div>
        ${starBtn}
      </div>`;
    actions = `
      <div class="up-more">
        ${inTeam ? (ct.captain === id ? `<button class="btn" disabled>${$t('{0} Капитан', ICON.crown)}</button>` : `<button class="btn" data-a="makeCaptain" data-id="${id}">${$t('{0} Капитан', ICON.crown)}</button>`) : `<button class="btn" data-a="toTeam" data-id="${id}" ${ct ? '' : 'disabled'}>${$t('В команду{0}', hasSlots() && openSlot() !== mainSlot() ? ` «${esc(slotName(ct, openSlot()))}»` : '')}</button>`}
        <button class="btn" data-a="sellOpen" data-id="${id}" ${e.shards ? '' : 'disabled'}>${$t('Продать {0}{1}', ICON.shardOf(`var(--r-${c.rarity})`), e.shards)}</button>
      </div>
      <button class="btn block share-btn" style="margin-top:8px" data-a="shareCard" data-id="${id}">${$t('{0} Поделиться картой', ICON.spark)}</button>`;
  } else {
    // полоска осколков — только если карта в карточке не «в стекле»: у карты в стекле она есть внизу самой карты
    lockPanel = `<div class="up-panel locked-up"><div class="up-head"><i class="up-lock">${ICON.shardOf(`var(--r-${c.rarity})`)}</i><div class="grow"><b>${$t('Ещё не открыта')}</b>
      <small>${c.special ? $t('Награда за 25 друзей — зови их в профиле, «Позови друга»')
        : $t('Осколков {0} из {1} — где взять:', e?.shards || 0, need)}</small></div></div>
      ${c.special ? '' : `${showPuzzle ? '' : `<div class="up-sbar big"><i style="--p:${Math.min(1, (e?.shards || 0) / need).toFixed(3)}"></i></div>`}${whereHtml(c)}`}</div>`;
    if (c.rarity === 'mythic' && !c.special && !S.shop) shopTodayCheck(id); // Mythic дня — в лавке; лавку ещё не открывали — узнать тихо
  }
  openSheet(`
    <div class="verse-bg" aria-hidden="true" style="--vc:${v.color};--t:${driftT()}"><div class="verse-motes">${motes(12)}</div></div>
    <button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
    <button class="x fav-b${favSet().has(id) ? ' on' : ''}" data-a="cardFav" data-id="${id}" aria-pressed="${favSet().has(id)}" aria-label="${$t('В избранные')}">${ICON.heart}</button>
    <h2>${esc(c.name)}</h2>
    <div class="detail">
      ${unlocked // открытая: нажатие на большую карту — галерея артов (кнопки «Арт» в ряду меток больше нет), в углу значок
        ? `<div class="ux-art-tap" data-a="galleryCard" data-id="${id}" role="button" aria-label="${$t('Галерея артов')}">${cardHtml(id, { anim: !showPuzzle, preview: !showPuzzle, album: showPuzzle, detail: true })}${gear ? itm.railsHtml(id) : ''}<i class="ux-art-hint" aria-hidden="true">${CF_EXPAND}</i></div>`
        : `<div>${cardHtml(id, { anim: !showPuzzle, preview: !showPuzzle, album: showPuzzle, detail: true })}</div>`}
      <div>
        ${gear ? itm.pickerHtml(id) : ''}
        <div class="tagline card-badges">
          <span style="--badge:var(--r-${c.rarity})">${ICI(`rarity-${c.rarity}`)}${esc(R.rarity[c.rarity].label)}</span>
          <span class="verse-badge">${verseIcon}${esc(v.name)}</span>
          <span>${STYLE_IC(c.style)}${esc(R.styles[c.style].label)}</span>
          <span class="role-badge">${ICI(ROLE_IC[c.role] || `role-${c.role}`)}${esc(R.roles[c.role].label)}</span>
          ${unlocked && e.red ? $t('<span class="tf-badge">Преображена</span>') : ''}
          ${gear ? itm.badgeHtml(id) : ''}
        </div>
        ${lockPanel}
        <div class="statl bars">${[['beauty', $t('Красота')], ['charm', $t('Шарм')], ['style', $t('Стиль')], ['charisma', $t('Харизма')], ['grace', $t('Грация')]]
          .map(([k, t]) => { const mark = gear ? itm.statMark(id, k) : ''; return `<div class="st-row ${k}${mark ? ' ux-it-up' : ''}" style="--p:${Math.min(1, st[k] / STAT_MAX).toFixed(3)}"><span><img class="st-ic" src="${STAT_IC(k)}" alt="" width="160" height="160">${t}</span><b data-card-stat="${k}">${cardNumber(st[k])}</b><i class="st-bar"><i></i></i>${mark}</div>`; }).join('')}
        </div>
      </div>
    </div>
    ${lvPanel}
    ${abSheetHead(c)}<div class="skill sk2"><i class="sk-ic"><img src="/visuals/icons/${ROLE_IC[c.role] || `role-${c.role}`}.webp?v=1" alt=""></i><div><b>${esc(skill.name)}<span>${$t('{0} Вдохн. · перезарядка {1} х.', skill.cost, skill.cd)}</span></b>${esc(skill.text)}.</div></div>
    ${abSheetHtml(c, unlocked ? e.level : 0)}
    ${aura ? `<div class="skill sk2 aura2"><i class="sk-ic"><img src="/visuals/icons/crown-tiara.webp?v=1" alt=""></i><div><b>${$t('Аура капитана')}</b>${esc(aura.text)}</div></div>` : ''}
    ${ny?.cardExtra(id) || ''}${skins?.cardRow(id) || ''}
    ${(() => {
      // круг стилей: свой стиль бьёт один сильнее (styleAdv), а тот, кто бьёт её стиль, получает меньше урона (styleDis)
      const strong = R.styles[c.style].beats, weak = Object.keys(R.styles).find((k) => R.styles[k].beats === c.style);
      const x = (n) => `×${Number(n).toLocaleString(locale())}`;
      return `<div class="sk-beats2">
        <div class="sb up"><small>${$t('Сильнее против')}</small><span>${STYLE_IC(strong)}${esc(R.styles[strong].label)}</span><b>${x(R.battle.styleAdv)}</b></div>
        ${weak ? `<div class="sb down"><small>${$t('Слабее против')}</small><span>${STYLE_IC(weak)}${esc(R.styles[weak].label)}</span><b>${x(R.battle.styleDis)}</b></div>` : ''}
      </div>`;
    })()}
    ${actions}${dock}`, VERSE_ICONS[c.verse] ? c.verse : 'special');
  if (!showPuzzle) {
    fx.tilt($('.sheet .detail > div'));
    if (!$('#overlay .sheet.swap')) fx.rollNumber($('.sheet .detail .bt .card-number'), st.beauty, { delay: 280 });
  }
  tut.emit('cardOpened');
}

// шкала характеристик: ~потолок прокачанной Mythic, чтобы полоски заметно росли с уровнем
const STAT_MAX = 900;
// Заготовка на время загрузки: мерцающие плашки вместо «Загрузка…»
function skel(kind = 'cards') {
  const bar = (w) => `<i class="sk-bar" style="width:${w}"></i>`;
  if (kind === 'rows') return `<div class="skel">${[0, 1, 2].map(() => `<div class="panel sk-panel">${bar('42%')}${[0, 1, 2].map(() => `<div class="sk-row"><i class="sk-ava"></i><div class="grow">${bar('60%')}${bar('35%')}</div><i class="sk-btn"></i></div>`).join('')}</div>`).join('')}</div>`;
  return `<div class="skel"><div class="panel sk-panel">${bar('46%')}<div class="sk-grid">${'<i class="sk-card"></i>'.repeat(6)}</div></div><div class="panel sk-panel">${bar('38%')}${bar('80%')}${bar('64%')}</div></div>`;
}
const upgradingCards = new Set();
async function upgradeCard(id, kind, button, count) {
  if (upgradingCards.has(id)) return;
  const before = S.me.cards[id];
  const sheet = $('.sheet.card-sheet');
  const from = button.getBoundingClientRect();
  upgradingCards.add(id);
  button.setAttribute('aria-busy', 'true');
  try {
    const result = await api(`card/${kind}`, kind === 'level' ? { id, n: count } : { id });
    // новая звезда и Преображение — сцена на весь экран (при выключенной анимации — полёт звезды и уведомление)
    let scene = false;
    const now = S.me.cards[id];
    if (kind === 'transform') {
      scene = await fx.transformScene({ before: cardHtml(id, { noVerse: true, preview: true, big: true, unit: { beauty: before.stats?.beauty || 0, stars: 5, alt: 0 } }),
        after: cardHtml(id, { noVerse: true, preview: true, big: true }), name: esc(S.CARDS[id].name), cap: now?.cap || 60,
        beautyFrom: before.stats?.beauty || 0, beautyTo: now?.stats?.beauty || 0 });
    } else if (kind === 'star') {
      scene = await fx.starUpScene({ cardHtml: cardHtml(id, { noVerse: true, preview: true, big: true }), name: esc(S.CARDS[id].name), stars: result.red || result.stars, max: 5,
        red: !!result.red, beautyFrom: before.stats?.beauty || 0, beautyTo: now?.stats?.beauty || 0, cap: now?.cap || 0 });
    }
    if (sheet && sheet === $('.sheet.card-sheet') && S.lastCard === id) {
      openCard(id);
      fx.upgradeFeedback($('.sheet.card-sheet'), kind, before.stats);
      if ((kind === 'star' || kind === 'transform') && !scene) fx.starFly(from, $('.sheet.card-sheet'));
    }
    render();
    if (kind === 'level') {
      toast(`${$t('Уровень {0} → {1}', before.level, result.level)}`, false, 'level-toast');
      tut.emit('leveled');
    } else if (!scene) {
      const cap = S.me.cards[id].cap;
      toast(kind === 'transform' ? `${$t('Преображена · макс. уровень {0}', cap)}` : result.red ? `${$t('Звезда Преображения {0} из 5 · макс. уровень {1}', result.red, cap)}` : `${$t('Звезда {0} из 5 · макс. уровень {1}', result.stars, cap)}`, false, 'star-toast');
    }
  } finally {
    upgradingCards.delete(id);
    button.removeAttribute('aria-busy');
  }
}

function openSell(id) {
  const e = S.me.cards[id];
  const c = S.CARDS[id];
  const price = S.roster.rarity[c.rarity].sell;
  // шаг 10 и «Лишние» / «Все» (01.12.2026, игрок: «у меня 200 повторок, тыкать бесит»); лишние — сверх того, что нужно тянке на все
  // оставшиеся звёзды (e.spare). Выбор задел осколки следующей звезды — та же строка, что раньше была только вверху
  const max = e.shards, spare = Math.min(e.spare || 0, max);
  const step = (n) => `<button class="btn${Math.abs(n) > 1 ? ' ten' : ''}" data-a="sellStep" data-d="${n}">${n < 0 ? '−' : '+'}${Math.abs(n) > 1 ? Math.abs(n) : ''}</button>`;
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Продать осколки')}</h2>
    <div class="muted small" style="margin-bottom:10px">${$t('{0} · {1} {2} за осколок. {3}', esc(c.name), price, pl(price, 'искра', 'искры', 'искр'), e.starNeed && e.shards <= e.starNeed ? $t('Эти осколки нужны для следующей звезды.') : '')}</div>
    <div class="sell-q"><div class="stepper">${max > 10 ? step(-10) : ''}${step(-1)}<b id="selln">1</b>${step(1)}${max > 10 ? step(10) : ''}</div><span id="sellsum"></span></div>
    ${max > 1 ? `<div class="sell-all">${spare > 1 && spare < max ? `<button class="btn" data-a="sellSet" data-n="${spare}">${$t('Лишние · {0}', spare)}</button>` : ''}<button class="btn" data-a="sellSet" data-n="${max}">${$t('Все · {0}', max)}</button></div>` : ''}
    ${e.starNeed && max > e.starNeed ? `<div class="small sell-warn" id="sellwarn" hidden>${$t('Эти осколки нужны для следующей звезды.')}</div>` : ''}
    <button class="btn primary block" style="margin-top:14px" data-a="sellDo" data-id="${id}">${$t('Продать')}</button>
    ${(() => {
      // распыление: только лишние (сверх нужного на красно-чёрные звёзды), недельный лимит общий
      const rate = S.roster.distill?.rate?.[c.rarity], left = S.me.distill?.left ?? 0;
      if (!rate || !e.spare || e.spare < rate[0]) return '';
      let n = 0, got = 0;
      while (n + rate[0] <= e.spare && got < left) { n += rate[0]; got += rate[1]; }
      return `<div class="sell-ess"><div class="grow"><b>${$t('Распылить в эссенцию')}</b><small>${$t('Лишних {0} · {1} → {2} · на этой неделе ещё {3}', e.spare, rate[0], rate[1], left)}</small></div>
        <button class="btn" data-a="distillCard" data-id="${id}" data-n="${n}" ${got ? '' : 'disabled'}>${ICON.essence}+${got}</button></div>`;
    })()}`);
  S.sellN = 1;
  S.sellMax = max;
  S.sellPrice = price;
  S.sellFree = e.starNeed && max > e.starNeed ? max - e.starNeed : max; // столько можно продать, не тронув следующую звезду
  sellSync();
}
// число, сумма, отметка выбранной кнопки и предупреждение — на месте, окно не пересобирается
function sellSync() {
  if (!$('#selln')) return;
  $('#selln').textContent = fmt(S.sellN);
  $('#sellsum').innerHTML = `${ICON.sparkN(S.sellN * S.sellPrice)}${fmt(S.sellN * S.sellPrice)}`;
  for (const b of document.querySelectorAll('.sell-all .btn')) b.classList.toggle('on', Number(b.dataset.n) === S.sellN);
  for (const b of document.querySelectorAll('.sell-q .stepper .btn')) b.disabled = Number(b.dataset.d) < 0 ? S.sellN <= 1 : S.sellN >= S.sellMax;
  const w = $('#sellwarn');
  if (w) w.hidden = S.sellN <= S.sellFree;
}

// Фильтр в выборе тянки для команды (09.11.2026): редкость, стиль, роль, верс — как в коллекции. Помнится, пока игра открыта
// (S.pickF); при смене фильтра перерисовываются только кнопки и сетка, окно не открывается заново.
const PICK_F0 = { r: 'all', s: 'all', role: 'all', v: 'all' };
const PICK_KEY = { r: 'rarity', s: 'style', role: 'role', v: 'verse' };
function pickCards() {
  const m = S.me, t = tmTeam(), f = S.pickF || PICK_F0;
  const all = S.roster.cards.filter((c) => m.cards[c.id]?.unlocked && !t.ids.includes(c.id))
    .sort((a, b) => m.cards[b.id].stats.beauty - m.cards[a.id].stats.beauty);
  return { all, list: all.filter((c) => Object.entries(PICK_KEY).every(([k, key]) => f[k] === 'all' || c[key] === f[k])) };
}
function pickFilters(all) {
  const f = S.pickF || PICK_F0;
  // в ряду только то, что есть среди доступных тянок; если выбирать не из чего — ряда нет
  const row = (k, items) => {
    const shown = items.filter(([v]) => all.some((c) => c[PICK_KEY[k]] === v));
    if (shown.length < 2 && f[k] === 'all') return '';
    return `<div class="tabs pick-tabs">${[['all', $t('Все')], ...shown].map(([v, t, col]) => `<button class="${f[k] === v ? 'on' : ''}" data-a="pickF" data-k="${k}" data-v="${v}"${col && f[k] !== v ? ` style="color:${col}"` : ''}>${t}</button>`).join('')}</div>`;
  };
  return row('r', RARITY_ORDER.map((r) => [r, S.roster.rarity[r].label, `var(--r-${r})`]))
    + row('s', Object.entries(S.roster.styles).map(([k, s]) => [k, esc(s.label)]))
    + row('role', Object.entries(S.roster.roles).map(([k, r]) => [k, esc(r.label)]))
    + row('v', S.roster.verses.filter((v) => v.id !== 'special').map((v) => [v.id, esc(v.name)]));
}
// пункт 8 разбора «Команды» (16.11.2026): под картой — как изменится сила команды (с союзом верса: замена Коалы на Анко
// показывала «±0», хотя союз +8% пропадал и сила падала 933 → 864), рядом — «союз ↑/↓»; первыми — кто даёт больше.
// 17.11.2026 (п. 8 второго разбора): «Сильнее» оставляет только тех, кто прибавит силы; сильнее никого нет — так и сказано;
// в черновике пустого слота — сила самой тянки. data-q — имя и верс для поиска на месте (pickSearch)
function pickGrid(slot, list) {
  const m = S.me, t = tmTeam(), draft = t === S.tmDraft, curId = t.ids[slot];
  const base = teamCalc(t.ids);
  const calc = (c) => { const ids = t.ids.slice(); ids[slot] = c.id; const k = teamCalc(ids); return { c, dv: k.power - base.power, du: k.union - base.union }; };
  let rows = list.map(calc);
  if (!draft) rows.sort((a, b) => b.dv - a.dv || (m.cards[b.c.id].stats.beauty - m.cards[a.c.id].stats.beauty));
  // «сильнее нет» — по всем тянкам, а не только попавшим под фильтр
  const note = !draft && curId && !pickCards().all.some((c) => calc(c).dv > 0) ? `<p class="pick-note">${$t('Сильнее {0} у тебя нет — любая замена ослабит команду', esc(S.CARDS[curId].name))}</p>` : '';
  if (S.pickUp && !draft) rows = rows.filter((r) => r.dv > 0);
  if (!rows.length) return `${note}<div class="pick-none"><span class="small muted">${$t('Под фильтр никто не подходит')}</span><button class="btn" data-a="pickF" data-k="reset">${$t('Сбросить фильтр')}</button></div>`;
  return `${note}<div class="grid pick-grid">${rows.map(({ c, dv, du }) => `<div class="pick-c" data-a="putSlot" data-i="${slot}" data-id="${c.id}" data-q="${esc(cqNorm(`${c.name} ${S.VERSES[c.verse]?.name || ''}`))}">${cardHtml(c.id)}${draft
    ? `<span class="pick-d">${$t('сила {0}', fmt(m.cards[c.id].stats.beauty))}</span>`
    : `<span class="pick-d ${dv > 0 ? 'up' : dv < 0 ? 'down' : ''}">${dv > 0 ? '+' : dv < 0 ? '−' : '±'}${fmt(Math.abs(dv))}${du ? `<i>${$t('союз')} ${du > 0 ? '↑' : '↓'}</i>` : ''}</span>`}</div>`).join('')}</div>
    <div class="pick-none q" hidden><span class="small muted">${$t('Никого не нашлось')}</span></div>`;
}
// поиск в выборе тянки — на месте, как в коллекции: карты прячутся атрибутом hidden, поле и клавиатура остаются
function pickSearch(value) {
  S.pickQ = value;
  const q = cqNorm(value);
  let n = 0;
  for (const cell of document.querySelectorAll('#overlay .pick-list .pick-c')) { const ok = !q || (cell.dataset.q || '').includes(q); cell.hidden = !ok; n += ok; }
  const none = $('#overlay .pick-none.q');
  if (none) none.hidden = n > 0;
}
document.addEventListener('input', (e) => { if (e.target.matches?.('input[data-pq]')) pickSearch(e.target.value); });
// перерисовка выбора тянки на месте: ряды фильтров (не прыгают в начало), быстрые фильтры, сетка, поиск
function pickRefresh() {
  const box = $('.sheet .pick-list'), bar = $('.sheet .pick-filters'), q = $('.sheet .pick-quick');
  if (!box || !bar) return;
  const { all, list } = pickCards();
  const x = [...bar.querySelectorAll('.pick-tabs')].map((r) => r.scrollLeft);
  bar.innerHTML = pickFilters(all);
  [...bar.querySelectorAll('.pick-tabs')].forEach((r, i) => { r.scrollLeft = x[i] || 0; });
  if (q) q.outerHTML = pickQuickRow(tmTeam());
  box.innerHTML = pickGrid(Number(box.dataset.slot), list);
  pickBarSync(); pickSearch(S.pickQ || ''); // число условий на «Фильтре» и набранный поиск — после перерисовки сетки
}
// «Фильтр» в выборе тянки: число выбранных условий на кнопке
const pickNf = () => Object.values(S.pickF || PICK_F0).filter((v) => v !== 'all').length;
function pickBarSync() {
  const b = $('#overlay [data-a="pickFOpen"]');
  if (!b) return;
  const n = pickNf();
  b.classList.toggle('on', !!n);
  b.querySelector('b')?.remove();
  if (n) b.insertAdjacentHTML('beforeend', `<b>${n}</b>`);
}
// быстрые фильтры выбора тянки (разбор «Команды» 17.11.2026, п. 8): «Сильнее», недостающая роль, тема дня, союз верса
function pickQuickRow(t) {
  const f = S.pickF || PICK_F0, draft = t === S.tmDraft;
  const gap = roleGap(t.ids.filter(Boolean)), st = S.me.theme?.style, kc = teamCalc(t.ids);
  const chips = [];
  if (!draft) chips.push(['up', '1', $t('Сильнее'), !!S.pickUp]);
  if (gap) chips.push(['role', gap, esc(S.roster.roles[gap].label), f.role === gap]);
  if (st) chips.push(['s', st, $t('Тема дня'), f.s === st]);
  if (kc.verse && kc.n >= 2) chips.push(['v', kc.verse, `${$t('Союз «{0}»', esc(S.VERSES[kc.verse].short || S.VERSES[kc.verse].name))}`, f.v === kc.verse]);
  if (!chips.length) return '';
  return `<div class="pick-quick">${chips.map(([k, v, label, on]) => `<button class="${on ? 'on' : ''}" data-a="pickQuick" data-qk="${k}" data-qv="${esc(v)}" aria-pressed="${on}">${label}</button>`).join('')}</div>`;
}
// Выбор тянки на место (п. 8): сверху — кто стоит сейчас (сила, роль, стиль) и «Сделать капитаном» с аурой этой тянки
// (п. 6); быстрые фильтры; разница силы — под картой, а не поверх подписи. В черновике пустого слота — просто выбор
// (с силой каждой) и «Убрать». preset — фильтр от «Нет Музы» и подсказки союза (п. 7): живёт до следующего обычного выбора
function openSlotPicker(slot, preset) {
  const t = tmTeam(), draft = t === S.tmDraft, curId = t.ids[slot];
  if (preset) { S.pickF = { ...PICK_F0, ...preset }; S.pickUp = false; S.pickFix = true; }
  else if (S.pickFix) { S.pickF = { ...PICK_F0 }; S.pickUp = false; S.pickFix = false; }
  const { all, list } = pickCards();
  S.pickQ = ''; // пункт 9 первого разбора: поиск и свёрнутые фильтры вместо четырёх рядов
  let head = '';
  if (curId) {
    const c = S.CARDS[curId], isCap = t.captain === curId, aura = auraShort(curId);
    head = `<div class="pk-cur">
        <div class="pk-cur-c">${cardHtml(curId, { noVerse: true, captain: isCap })}</div>
        <div class="pk-cur-i"><b>${esc(c.name)}</b>
          <small>${$t('сила {0}', fmt(S.me.cards[curId]?.stats?.beauty || 0))} · ${esc(S.roster.roles[c.role]?.label || '')} · ${esc(S.roster.styles[c.style]?.label || '')}</small>
          ${isCap ? `<span class="pk-capnow"><img src="/visuals/icons/crown-tiara.webp?v=1" alt=""><span>${$t('Капитан')}<small>${aura || $t('ауры нет — она у Epic и выше')}</small></span></span>`
            : `<button class="btn pk-cap" data-a="captainSlot" data-i="${slot}"><img src="/visuals/icons/crown-tiara.webp?v=1" alt=""><span>${$t('Сделать капитаном')}<small>${aura || $t('ауры нет — она у Epic и выше')}</small></span></button>`}
          <div class="pk-cur-b"><button class="btn" data-a="card" data-id="${curId}">${$t('Карточка')}</button>${draft ? `<button class="btn" data-a="draftRemove" data-i="${slot}">${$t('Убрать')}</button>` : ''}</div>
        </div></div>`;
  }
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${slot < 3 ? `${$t('Подиум {0}', slot + 1)}` : `${$t('Запас {0}', slot - 2)}`}</h2>
    ${head}
    ${all.length ? `<div class="pick-sub">${!curId ? $t('Кого поставить:') : draft ? $t('Заменить на:') : $t('Заменить на — как изменится сила команды:')}</div>
      <div class="pick-bar"><label class="cf-search">${CF_SEARCH}<input type="search" data-pq enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="${$t('Поиск по имени')}" aria-label="${$t('Поиск по имени')}"></label><button class="cf-btn ${pickNf() ? 'on' : ''}" data-a="pickFOpen" aria-expanded="${!!S.pickOpen}">${CF_FUNNEL}<span>${$t('Фильтр')}</span>${pickNf() ? `<b>${pickNf()}</b>` : ''}</button></div>
      ${pickQuickRow(t)}
      <div class="pick-filters" ${S.pickOpen ? '' : 'hidden'}>${pickFilters(all)}</div><div class="pick-list" data-slot="${slot}">${pickGrid(slot, list)}</div>`
    : emptyGuide('cards', $t('Других тянок пока нет'), $t('Новые тянки выпадают в крутках, а ещё их собирают из осколков за бои.'), $t('<button class="btn primary" data-a="tab" data-t="gacha">К круткам</button>'))}`);
  $('#overlay .sheet')?.classList.add('tm-pick-sh'); // крестик и кнопки листа — по 40+ px (п. 11)
}

function openTeamPickFor(id) {
  const t = curTeam();
  if (!t || tmTeam() !== t) { toast($t('Этот слот пуст — сначала собери в нём команду')); return; }
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Кого заменить?')}</h2>
    ${hasSlots() ? `<div class="small muted" style="margin:-4px 0 10px">${esc(slotName(t, openSlot()))}</div>` : ''}
    <div class="grid five">${t.ids.map((tid, i) => `<div data-a="putSlot" data-i="${i}" data-id="${id}">${cardHtml(tid, { noVerse: true, captain: tid === t.captain })}</div>`).join('')}</div>`);
}

// ---------- Магазин ----------
// Полночь по Москве (UTC+3) — когда обновляются витрина, задания и награды.
function nextMskMidnight() {
  const msk = new Date(now() + 3 * 3600000);
  return Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate() + 1) - 3 * 3600000;
}

// Магазин. Разбор 17.11.2026 (хозяин игры: «Все пункты» из двенадцати; блок «Магазин: разбор» в конце skin.css).
// Лавка ниже — витрина в окне без потолка и ящиков (.sv-win), часы и «Обновить» — одной строкой под вывеской; под Лавкой —
// прилипающий ряд разделов (Лавка · Mythic дня · Билеты · Искры, shopNavWatch подсвечивает текущий); не хватает искр —
// кнопка не гаснет, а показывает цену розовым с «+» или «Не хватает N» и открывает пополнение (topUp); на карте в Лавке —
// «+3» и что даст покупка («откроет», «новая», «★»), нажатие по карте — окно товара (shopItemHtml); Mythic дня — «было →
// станет»; эссенция до Преображения — строкой; билеты компактнее, «−10%» наклейкой; «Блеск» и пропуск — выгодами-фишками,
// нажатие по всей карточке — подробности; выгодный пак — крупно, ×2 первой покупки — наклейкой; пустая продажа — строкой.
const shortBy = (price) => Math.max(0, price - (S.me?.iskry || 0));
const BUY_PLUS = '<i class="buy-plus" aria-hidden="true">+</i>';
// «+N» новой акции (04.12.2026, хозяин игры: «сделай еще что после новой акции в магазине тут значок был +1 до того момента
// пока не просмотрит»): me.deals — идущие акции, которых у игрока нет (payments.js dealsOn); просмотренные — localStorage
// uwuDealSeen:<id игрока> (карточка акции хоть раз была на экране: её шапка видна на 60% — shopNavWatch). Пока есть
// непросмотренные — «+N» на вкладке «Магазин» (точка подарка дня под ним прячется — класс dn) и на разделе «Искры», где
// карточки акций. Метки ставит dealBadgeSync поверх готовой разметки (render зовёт её и после тихой перерисовки): в самой
// разметке их нет, поэтому погасшая метка не делает экран «другим» для тихой перерисовки и страница не пересобирается.
// Стили — блок DEALNEW04 в конце skin.css
function dealSeenKey() { return `uwuDealSeen:${S.me?.id || 0}`; }
function dealSeenList() {
  try { const a = JSON.parse(localStorage.getItem(dealSeenKey()) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function dealsNew() { const seen = dealSeenList(); return (S.me?.deals || []).filter((id) => !seen.includes(id)); }
function dealSeen(ids) {
  const was = dealSeenList(), add = ids.filter((id) => !was.includes(id));
  if (!add.length) return;
  try { localStorage.setItem(dealSeenKey(), JSON.stringify([...was, ...add].slice(-30))); } catch {}
  dealBadgeSync();
}
function dealPillSync(host, cls, n) {
  let p = host.querySelector(`.${cls}`);
  if (!n) { p?.remove(); return; }
  if (!p) { p = document.createElement('b'); p.className = cls; p.setAttribute('aria-hidden', 'true'); host.append(p); }
  p.textContent = `+${n}`;
}
function dealBadgeSync() {
  const n = dealsNew().length, b = $('.nav [data-t="shop"]'), ic = b?.querySelector('.nav-icon');
  if (ic) {
    dealPillSync(ic, 'nav-new', n);
    ic.classList.toggle('dn', n > 0);
    if (n) b.setAttribute('aria-label', `${$t('Магазин')} · ${$t('новая акция')}`); else b.removeAttribute('aria-label');
  }
  const ch = $('.shop-nav [data-s="stars"]');
  if (ch) dealPillSync(ch, 'shop-new', n);
  // наряды (public/skins.js): «+N» на «Нарядах» — новые наряды, пока полку не видели
  const sk = $('.shop-nav [data-s="skins"]');
  if (sk) dealPillSync(sk, 'shop-new', skins?.newCount() || 0);
}

function shopPage() {
  if (!S.shop) { if (!S.pv) loadShop(); return skel('cards'); }
  const sh = S.shop;
  const m = S.me;
  const regular = sh.packs.filter((p) => !p.starter && !p.sub && !p.pass && !p.deal && !p.nyTickets && !p.skin);
  const bestPack = regular.length ? regular.reduce((a, b) => (b.iskry / b.stars > a.iskry / a.stars ? b : a)).id : '';
  const w = sh.weekly;
  // товар на подушке витрины (одна цельная картинка, две полки по три): карта + ценник на передней стенке
  const item = (s, k) => {
    const c = S.CARDS[s.id];
    const free = s.price === 0;
    const short = s.bought ? 0 : shortBy(s.price);
    const e = m.cards[s.id];
    const need = S.roster.rarity[c.rarity].unlock;
    // п. 5: что даст покупка — откроет тянку, новая (ещё не открыта), хватит на звезду
    const st = s.bought ? '' : !e?.unlocked ? ((e?.shards || 0) + s.count >= need ? 'open' : 'new')
      : e.starNeed && e.shards < e.starNeed && e.shards + s.count >= e.starNeed ? 'star' : '';
    const stTxt = { open: $t('откроет'), new: $t('новая'), star: '★' }[st] || '';
    const gift = free && !s.bought; // второй разбор, п. 2: подарок дня — «Забрать» с бантом и бликом
    return `<div class="sv-item p${k % 3} r${k < 3 ? 0 : 1} ${s.bought ? 'bought' : ''} ${S.justSold === s.i ? 'just-sold' : ''} ${S.shopSwap ? 'swap-in' : ''} ${free ? 'free' : ''}" style="--rc:var(--r-${c.rarity});--k:${k}">
      <div class="sv-card" data-a="${s.bought ? 'card' : 'shopItem'}" data-id="${s.id}" data-i="${s.i}"><i class="sv-spot" aria-hidden="true"></i>${cardHtml(s.id, { preview: true })}
        ${s.bought ? '' : `<span class="sv-cnt${st ? ` st-${st}` : ''}">${ICON.shardOf(`var(--r-${c.rarity})`)}+${s.count}${stTxt ? `<em>${stTxt}</em>` : ''}</span>`}</div>
      <button class="sv-tag ${short ? 'poor' : ''}" ${s.bought ? 'disabled' : short ? `data-a="topUp" data-need="${short}"` : `data-a="shopBuy" data-i="${s.i}"`}${gift ? ` aria-label="${$t('Подарок дня — забрать')}"` : ''}><i class="sv-hit" aria-hidden="true"></i>${s.bought ? `${CHECK_SVG}<span>${$t('куплено')}</span>` : gift ? `${GIFT_SVG}<span>${$t('Забрать')}</span><i class="sv-shine" aria-hidden="true"><b></b></i>` : `${ICON.sparkN(s.price)}${fmt(s.price)}`}${short ? BUY_PLUS : ''}</button>
    </div>`;
  };
  const fxl = `<div class="shop-fx" aria-hidden="true"><i class="shop-glow win"></i><i class="shop-glow l"></i><i class="shop-glow r"></i>${'<u></u>'.repeat(14)}${'<b></b>'.repeat(6)}${'<s></s>'.repeat(4)}</div>`; // <u> — свет фонариков витрины, места — в visuals.css
  // п. 6: часы и «Обновить» — рядом, под вывеской: оба про то, когда витрина сменится
  const bar = (() => {
    const left = nextMskMidnight() - now(), soon = left < 3600e3;
    const rs = shortBy(sh.refreshCost);
    const clock = `<span class="sv-clock countdown ${soon ? 'soon' : ''}" title="${$t('Товары обновятся')}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${soon ? `${$t('скоро новые товары · {0}', fmtLeft(left))}` : `${$t('новые через {0}', fmtLeft(left))}`}</span>`;
    const ref = sh.refreshesLeft > 0 ? `<button class="sv-ref${rs ? ' poor' : ''}" ${rs ? `data-a="topUp" data-need="${rs}"` : 'data-a="shopRefresh"'} aria-label="${$t('Новые товары сейчас: {0} искр, осталось {1}', sh.refreshCost, sh.refreshesLeft)}"><i class="sv-hit" aria-hidden="true"></i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg><b>${$t('Обновить')}</b><span>${ICON.sparkN(sh.refreshCost)}${sh.refreshCost}</span>${rs ? BUY_PLUS : ''}<i class="sv-ref-n">${sh.refreshesLeft}</i></button>` : '';
    return `<div class="sv-bar">${clock}${ref}</div>`;
  })();
  // п. 1: ряд разделов — прилипает к верху, нажатие — к разделу
  // наряды (public/skins.js, макет 10.12.2026): раздел — второй, кнопка «Наряды» после «Лавки», «Mythic дня» тогда — «Mythic»
  const sk = !!skins?.has();
  const nav = `<nav class="shop-nav" aria-label="${$t('Разделы магазина')}">${[['lavka', $t('Лавка')], sk ? ['skins', $t('Наряды')] : null, ['mythic', w.daily && !sk ? $t('Mythic дня') : 'Mythic'], sh.tickets ? ['tickets', $t('Билеты')] : null, ['stars', $t('Искры')]].filter(Boolean)
    .map(([k, t], j) => `<button class="${j ? '' : 'on'}" data-a="shopGo" data-s="${k}">${t}</button>`).join('')}</nav>`;
  // второй разбор, п. 4: всё раскуплено — витрина гаснет, посередине табличка: когда новые и «Обновить» главной кнопкой
  const lav = sh.slots.slice(0, 6), allSold = lav.length > 0 && lav.every((x) => x.bought);
  const soldOut = !allSold ? '' : (() => {
    const rs = shortBy(sh.refreshCost);
    const ref = sh.refreshesLeft > 0
      ? `<button class="btn ${rs ? 'short' : 'primary ux-hot'} ux-slash sv-out-ref" ${rs ?`data-a="topUp" data-need="${rs}"` : 'data-a="shopRefresh"'}><span>${$t('Обновить')} · ${ICON.sparkN(sh.refreshCost)}${sh.refreshCost}${rs ? BUY_PLUS : ''}</span><small>${$t('новые товары сейчас · ещё {0}', sh.refreshesLeft)}</small></button>`
      : `<small class="sv-out-no">${$t('Обновлений на сегодня больше нет')}</small>`;
    return `<div class="sv-out" role="status"><b>${$t('Всё раскуплено')}</b><span class="sv-out-t">${$t('новые через {0}', fmtLeft(nextMskMidnight() - now()))}</span>${ref}</div>`;
  })();
  return `
    <div class="panel sv uwu-shop" id="sh-lavka">
      <div class="sv-win"><div class="sv-scene${allSold ? ' all-sold' : ''}">${fxl}
        <h2 class="sv-sign">${$t('Лавка UWU')}</h2>
        ${bar}
        ${sh.slots.slice(0, 6).map(item).join('')}
        ${soldOut}
      </div></div>
    </div>
    ${nav}
    ${sk ? skins.section() : ''}
    ${(() => {
      const c = S.CARDS[w.id];
      const e = m.cards[w.id];
      const need = S.roster.rarity.mythic.unlock;
      const have = e?.unlocked ? need : Math.min(need, e?.shards || 0);
      const after = Math.min(need, have + (w.count || 1));
      const left = need - have;
      const ws = w.bought ? 0 : shortBy(w.price);
      // Mythic дня (с 09.11.2026): новая каждый день в полночь по Москве (nextAt), купить — раз в неделю;
      // старый сервер — Mythic недели (недели с понедельника по Москве, как weekKey)
      const d = Math.floor((now() + 3 * 3600e3) / 86400e3);
      const nextAt = w.nextAt || ((Math.floor((d + 3) / 7) + 1) * 7 - 3) * 86400e3 - 3 * 3600e3;
      if (!S.pv) setTimeout(() => { const el = $('.wk2-card'); if (el && !el.dataset.tilt) { el.dataset.tilt = '1'; fx.tilt(el); } }, 0);
      return `<div class="panel wk2" id="sh-mythic" style="--rc:var(--r-mythic)">
        <div class="wk2-head"><h3>${w.daily ? $t('Mythic дня') : $t('Недельный Mythic')}</h3><span class="wk2-timer">${$t('новая через {0}', fmtLeft(nextAt - now()))}</span></div>
        <div class="wk2-body">
          <div class="wk2-card" data-a="card" data-id="${w.id}"><i class="wk2-glow" aria-hidden="true"></i>${cardHtml(w.id, { preview: true, anim: true })}</div>
          <div class="wk2-info">
            <small>${w.daily ? `${$t('Осколок Mythic · {0}', esc(S.VERSES[c.verse]?.name || ''))}` : $t('Осколок Mythic баннера')}</small>
            <b>${esc(c.name)}</b>
            ${e?.unlocked ? $t('<span class="wk2-note">Уже открыта — осколок пойдёт на звёзды</span>')
              // п. 7: «было → станет» — сколько осколков после покупки
              : `<div class="wk2-prog two" style="--pa:${(have / need).toFixed(3)};--pb:${(after / need).toFixed(3)}"><i class="add"></i><i class="was"></i></div>
                <span class="wk2-note">${w.bought ? $t('{0} из {1} осколков', have, need) : $t('{0} → {1} из {2} осколков', have, after, need)}${!w.daily && left ? ` ${$t('· ещё {0} {1}', left, pl(left, 'неделя', 'недели', 'недель'))}` : ''}</span>`}
            ${w.daily && w.per !== 'day' ? `<span class="wk2-note">${w.bought ? $t('В лавке каждый день новая — следующая покупка на новой неделе') : $t('Купить можно одну в неделю — в любой день')}</span>` : ''}
            ${w.bought ? `<button class="btn primary block wk2-buy" disabled>${w.per === 'day' ? $t('Куплено сегодня') : $t('Куплено на этой неделе')}</button>`
              : ws ? `<button class="btn block wk2-buy short" data-a="topUp" data-need="${ws}"><span>${$t('Не хватает {0}', `${RWS(ws)}${fmt(ws)}`)}${BUY_PLUS}</span><small>${$t('цена {0}', fmt(w.price))}</small></button>`
              : `<button class="btn primary block wk2-buy" data-a="shopWeekly">${RWS(w.price)}${fmt(w.price)}</button>`}
          </div>
        </div>
      </div>`;
    })()}
    ${sh.essence ? (() => {
      // п. 8: пока Преображение не близко (ни эссенции, ни тянки на 5 звёздах) — одна строка вместо товара
      const near = (m.essence || 0) > 0 || Object.values(m.cards).some((x) => x.unlocked && ((x.stars || 0) >= 5 || x.transform || x.red));
      if (!near) return `<div class="shop-line"><i class="wk-ess-ic">${ICON.essence}</i><small>${$t('Эссенция ×{0} для Преображения — откроется, когда у тянки будет 5 звёзд', sh.essence.n)}</small></div>`;
      const es = sh.essence.bought ? 0 : shortBy(sh.essence.price);
      return `<div class="panel wk-ess">
        <i class="wk-ess-ic">${ICON.essence}</i>
        <div class="grow"><b>${$t('Эссенция ×{0}', sh.essence.n)}</b><small>${$t('для Преображения · раз в неделю · у тебя {0}', fmt(m.essence || 0))}</small></div>
        ${sh.essence.bought ? `<button class="btn primary" disabled>${$t('Куплено')}</button>`
          : es ? `<button class="btn short" data-a="topUp" data-need="${es}">${RWS(sh.essence.price)}${fmt(sh.essence.price)}${BUY_PLUS}</button>`
          : `<button class="btn primary" data-a="shopEssence">${RWS(sh.essence.price)}${fmt(sh.essence.price)}</button>`}
      </div>`;
    })() : ''}
    ${sh.tickets ? (() => {
      // Билеты для круток за искры: баннер верса и стандартный пак, по 1 и по 10 (десяток со скидкой); п. 9 — компактнее
      const T = sh.tickets;
      const off = Math.round((1 - T.ten / (T.one * 10)) * 100);
      const btn = (kind, n, price, primary, extra = '') => { const s = shortBy(price);
        return `<button class="btn${primary ? ' primary' : ''}${s ? ' short' : ''}" ${s ? `data-a="topUp" data-need="${s}"` : `data-a="tixBuy" data-kind="${kind}" data-n="${n}"`}><b>×${n}</b><span>${RWS(price)}${fmt(price)}${s ? BUY_PLUS : ''}</span>${extra}</button>`; };
      const card = (kind, title, sub, bg) => `<div class="tks-card ${kind}" style="--bg:url('${bg}')">
          <div class="tks-top">${RW(kind === 'verse' ? 'ticket-verse' : 'ticket-std')}<div class="grow"><b>${title}</b><small>${sub}</small></div><span class="tks-have">${$t('у тебя {0}', m.tickets[kind] || 0)}</span></div>
          <div class="tks-btns">${btn(kind, 1, T.one, false)}${btn(kind, 10, T.ten, true)}${off > 0 ? `<em class="tks-off">−${off}%</em>` : ''}</div>
        </div>`;
      return `<div class="panel tks" id="sh-tickets">
        <h3>${$t('Билеты для круток')}</h3>
        ${(() => { const bl = bannersOf(m); return card('verse', $t('Билет баннера'), bl.length > 1 ? `${$t('крутка на баннере «{0}» или «{1}»', esc(bl[0].name), esc(bl[1].name))}` : `${$t('крутка на баннере «{0}»', esc(bl[0].name))}`, `/banners/${esc(bl[0].verse)}.webp?v=2`); })()}
        ${card('std', $t('Билет стандартного пака'), $t('крутка по всем версам'), '/banners/std.webp?v=2')}
      </div>`;
    })() : ''}

    <div class="panel stars-panel${sg.on() ? ' sg-on' : ''}" id="sh-stars">
      <h3>${pay.on() ? $t('Наборы и подписка') : $t('Искры')}</h3>
      ${pay.on() ? `<p class="pm-hint">${IC('star-gold')}<span>${$t('Звёзды, СБП, карты РФ и иностранные, PayPal — способ выберешь, когда нажмёшь на цену')}</span></p>` : ''}
      ${sg.bar()}
      ${(() => {
        // подарки за звёзды (20.11.2026, public/star-gift.js): в режиме «В подарок» — все товары (и те, что себе уже не купить),
        // цена — кнопкой «Подарить», без ×2 первой покупки и без своего срока «Блеска»
        const gm = sg.on();
        const list = gm ? sh.gifts : sh.packs;
        // товары картинками: стартовый набор, «Блеск» и пропуск — широкими карточками с выгодами-фишками (п. 10), выгодный
        // пак — крупно, остальные — сеткой в два столбца без дырки (п. 11)
        const img = (p) => `<img class="sx-img" src="/visuals/stars/${esc(p.id)}.webp?v=2" alt="" width="256" height="256" decoding="async" onerror="this.src='/visuals/icons/iskry.webp?v=2'">`;
        const price = (p) => (gm ? sg.btn(p) : priceBtn(p));
        const name = (p) => p.sub ? (gm ? sg.nameOf(p) : $t('Подписка «Блеск»')) : p.pass ? $t('Премиум-пропуск') : p.starter ? $t('Стартовый набор') : `${fmt(p.iskry)} ${pl(p.iskry, 'искра', 'искры', 'искр')}`;
        const sub = S.roster.sub;
        // второй разбор, п. 12: срок сезона на пропуске
        const seasonLeft = () => { const ms = (S.me.season?.endsAt || 0) - now(); if (ms <= 0) return '';
          const d = Math.floor(ms / 864e5); return { t: $t('сезон ещё {0}', d >= 1 ? `${d} ${pl(d, 'день', 'дня', 'дней')}` : fmtLeft(ms)), cls: 'tm' }; };
        // главная выгода в фишках — золотом ({ t }), остальные — как были
        const perks = (p) => (p.sub ? [{ t: `${RWS(sub.dailyIskry)}${sub.dailyIskry} ${$t('в день')}` }, `${sub.dailyStd} ${pl(sub.dailyStd, 'крутка', 'крутки', 'круток')} ${$t('в день')}`, $t('+{0} побед с наградой', sub.extraWins), sub.extraChests ? $t('+{0} сундук подиума', sub.extraChests) : '',
          S.me.sub?.active && !gm ? `<i class="on">${$t('активна до {0}', new Date(S.me.sub.until).toLocaleDateString(locale()))}</i>` : `${sub.days} ${pl(sub.days, 'день', 'дня', 'дней')}`]
          : p.pass ? [$t('награды 20 уровней'), { t: $t('Mythic на выбор') }, $t('рамка'), seasonLeft()]
          // стартовый: с 25.11.2026 ещё крутки баннера (ticketsVerse) — фишкой со значком билета
          : p.starter ? [`${RWS(p.iskry)}${fmt(p.iskry)}`, p.ticketsVerse ? `${RW('ticket-verse')}${fmt(p.ticketsVerse)} ${pl(p.ticketsVerse, 'крутка', 'крутки', 'круток')}` : '',
            { t: `${packPick(p)} ${$t('на выбор')}` }, p.autoBattle ? $t('автобой') : ''] : []).filter(Boolean)
          .map((t) => (typeof t === 'object' ? `<i class="${t.cls || 'hot'}">${t.t}</i>` : t.startsWith('<i class=') ? t : `<i>${t}</i>`)).join('');
        const baseRate = Math.min(...list.filter((p) => p.iskry && !p.starter && !p.sub && !p.pass && !p.deal && !p.nyTickets && !p.skin).map((p) => p.iskry / p.stars));
        const bonus = (p) => Math.round(((p.iskry / p.stars) / baseRate - 1) * 100);
        // бонусы у всех (17.11.2026, хозяин игры: «выдели в целом бонусы на всех подписках наборах и пропуске»): у набора —
        // наклейка «+N%» и «+N бонусом» (искр сверх цены самого простого набора), ×2 первой покупки — розовой плашкой; у «Блеска»,
        // пропуска и стартового — сколько это в искрах (value с сервера, по ценам Лавки и круток) и «выгоднее наборов ×N»
        // против самого выгодного набора
        const bestRate = Math.max(...list.filter((p) => p.iskry && !p.starter && !p.sub && !p.pass && !p.deal && !p.nyTickets && !p.skin).map((p) => p.iskry / p.stars));
        const extra = (p) => p.iskry - Math.round(p.stars * baseRate);
        const xOf = (p) => (p.value && bestRate > 0 ? Math.round(p.value / p.stars / bestRate) : 0);
        const deal = (t) => `<span class="sx-deal">${t}</span>`;
        const plus = (p) => (extra(p) > 0 ? `<span class="sx-plus">${$t('+{0} бонусом', fmt(extra(p)))}</span>` : '');
        const valueLine = (p) => (!p.value ? '' : `<span class="sx-val">${p.sub ? $t('≈ {0} искр за {1} дней', fmt(p.value), sub.days)
          : p.pass ? $t('≈ {0} искр в наградах сезона', fmt(p.value)) : $t('≈ {0} искр сразу', fmt(p.value))}</span>`);
        const special = list.filter((p) => (p.starter || p.sub || p.pass) && !p.deal);
        // новогодний ивент (14.12.2026): акции ивента, вращения рулетки и наряды — своим разделом «Новогодняя ярмарка» (ny.shopHtml)
        const plain = list.filter((p) => !special.includes(p) && !p.deal && !p.nyTickets && !p.skin);
        // акция недели (20.11.2026, server/config.js STARS_PACKS — набор с deal): шапка-картинка с названием на затемнении,
        // «выгоднее наборов ×N», сколько осталось; что внутри — плитками; цена (или «Подарить») — крупно внизу
        // акций может идти две (26.11.2026: на стенде с DEAL_PREVIEW следующая видна, пока идёт прежняя) — карточкой каждая
        const deals = list.filter((p) => p.deal && p.deal.to > now() && !ny?.isNyPack(p));
        const dealCard = (p) => {
          const left = p.deal.to - now(), d = Math.floor(left / 864e5);
          const tl = d >= 1 ? $t('ещё {0} {1}', d, pl(d, 'день', 'дня', 'дней')) : fmtLeft(left);
          // акция-конструктор (10.12.2026, public/deal-build.js): плитки наград — переключатели, цена — по оставленному
          if (p.parts) return bd.card(p, { gm, tl, bestRate, price: (e) => (gm ? sg.btn(e) : priceBtn(e)), mine: gm ? sg.mine(p) : '' });
          const n = p.picks || 1;
          const tile = (ic, b, t, cls = '') => `<div class="sx-dt${cls}"><i aria-hidden="true">${ic}</i><b>${b}</b><small>${t}</small></div>`;
          // тянки только одного верса (акция «Дары Тейвата», 03.12.2026: pick.verse) — его короткое имя в подписи
          const pv = p.pick?.verse && S.VERSES[p.pick.verse];
          // «Дары Тейвата» (04.12.2026): и тянки с ресурсами, и украшения — плитки ресурсов сверху (тянки — во всю ширину, пятой —
          // вещь наугад), украшения рядом ниже (.sx-dlooks.x0 — без искр и эссенции: они уже в плитках)
          const L = p.looks, full = !!(L && p.pick);
          const tiles = [
            p.pick ? tile(IC(p.pick.rarity === 'mythic' ? 'mythic-heart' : 'chest-legendary'), n > 1 ? `×${n}` : '1',
              pv ? $t('{0} «{1}» на выбор', S.roster.rarity[p.pick.rarity]?.label || '', esc(pv.short || pv.name)) : $t('{0} на выбор', S.roster.rarity[p.pick.rarity]?.label || ''), full ? ' wide' : '') : '',
            p.iskry ? tile(RWS(p.iskry), fmt(p.iskry), pl(p.iskry, 'искра', 'искры', 'искр')) : '',
            p.ticketsVerse ? tile(RW('ticket-verse'), fmt(p.ticketsVerse), $t('круток баннера')) : '',
            p.essence ? tile(ICON.essence, fmt(p.essence), $t('эссенции')) : '',
            // вещь наугад (p.item — только качество: вид выпадет при оплате) — пустое гнездо её цвета с «?»
            p.item ? tile(itemMystery(p.item.q), `+${itemPct(p.item.q)}%`, itemQName(p.item.q)) : '',
            // новогодняя акция (14.12.2026): вращения рулетки подарков сверху
            p.nySpins ? tile(ny.WHEEL_IC, `+${fmt(p.nySpins)}`, pl(p.nySpins, 'вращение', 'вращения', 'вращений'), ' ny-dt') : '',
          ].filter(Boolean).join('');
          // набор с украшениями (акция «Сладкая тьма», 26.11.2026, p.looks — LOOK_SETS в cosmetics.js): вместо плиток ресурсов —
          // сами украшения превью (рамка на карте-аватаре, фон и витрина — их картинки, плашка титула, первый стикер набора) и искры
          const lk = (cls, pv, b) => `<div class="sx-lk ${cls}"><span class="sx-lk-pv">${pv}</span><b>${b}</b></div>`;
          const looks = L ? [
            L.frame ? lk('fr', `<span class="prof-ava fr-prev pf pf-${esc(L.frame)}" aria-hidden="true">${playerAvaCard(myAva(), { preview: true, noVerse: true })}</span>`, $t('Рамка')) : '',
            L.bg && PROFILE_BGS[L.bg] ? lk('bg', `<i style="background-image:url('${PROFILE_BGS[L.bg].img}')"></i>`, $t('Фон профиля')) : '',
            L.stage && SHOWCASES[L.stage] ? lk('st', `<i style="background-image:url('${SHOWCASES[L.stage].img}')"></i>`, $t('Витрина')) : '',
            L.title ? lk('tl', titlePlate(L.title, esc(S.roster.titles?.[L.title] || '')), $t('Титул')) : '',
            // у полного набора стикеры во всю строку — первые четыре
            L.emotes && EMOTE_PACKS[L.emotes] ? lk('em', EMOTE_PACKS[L.emotes].ids.slice(0, full ? 4 : 1).map((id) => `<img src="${emoteSrc(id)}" alt="" width="256" height="256" decoding="async">`).join(''), $t('{0} живых эмодзи', EMOTE_PACKS[L.emotes].ids.length)) : '',
            !full && p.iskry ? lk('ik', `${RWS(p.iskry)}<em>${fmt(p.iskry)}</em>`, pl(p.iskry, 'искра', 'искры', 'искр')) : '',
            // эссенция (26.11.2026, «и 100 эссенций добавим») — третьей плиткой в нижнем ряду (.sx-dlooks.x3)
            !full && p.essence ? lk('es', `${ICON.essence}<em>${fmt(p.essence)}</em>`, $t('эссенции')) : '',
          ].filter(Boolean).join('') : '';
          return `<div class="sx-dealc pack-row${gm ? ' gift' : ''}${L ? ' looks' : ''}${full ? ' full' : ''}" data-deal="${esc(p.id)}">
            <div class="sx-dhero" style="--dimg:url('/visuals/stars/${esc(p.art || p.id)}-hero.webp?v=1')">${xOf(p) >= 2 ? deal($t('выгоднее наборов ×{0}', xOf(p))) : ''}
              <span class="sx-dtime">${IC('clock')}<span>${p.nySpins ? $t('новогодняя акция · {0}', tl) : $t('акция недели · {0}', tl)}</span></span>
              <div class="sx-dtitle"><h4>${esc(p.name || '')}</h4>${full && p.value ? `<span>${$t('≈ {0} искр с вещью и украшениями', fmt(p.value))}</span>` : L ? `<span>${p.essence ? $t('украшения навсегда + {0} искр и {1} эссенции', fmt(p.iskry || 0), fmt(p.essence)) : $t('украшения навсегда + {0} искр', fmt(p.iskry || 0))}</span>` : p.value ? `<span>${$t('≈ {0} искр сразу', fmt(p.value))}</span>` : ''}</div></div>
            ${p.exclusive ? `<div class="sx-dexcl"><span>${SKULL_SVG}<b><em>${$t('Эксклюзив')}</em><small>${$t('больше не вернётся')}</small></b>${SKULL_SVG}</span></div>` : ''}
            ${full ? `<div class="sx-dgrid">${tiles}</div><div class="sx-dlooks x0">${looks}</div>`
              : L ? `<div class="sx-dlooks${p.essence ? ' x3' : ''}">${looks}</div>` : `<div class="sx-dgrid">${tiles}</div>`}
            <div class="sx-dfoot">${gm ? sg.mine(p) || `<small class="sx-donce">${$t('одному игроку — один раз')}</small>` : `<small class="sx-donce">${$t('один на игрока · только неделю')}</small>`}${price(p)}</div>
          </div>`;
        };
        const info = (p) => (gm ? '' : p.sub ? ' data-a="subInfo"' : p.pass ? ' data-a="seasonOpen"' : '');
        const pic = (p) => `<span class="sx-imgw">${img(p)}${p.double ? '<span class="sx-x2">×2</span>' : ''}</span>`;
        // ×2 первой покупки — словами, без суммы (хозяин игры: «давай сделаем первая покупка х2 а не цифрами»)
        const first = (p) => (p.double ? `<small class="sx-first">${$t('первая покупка ×2')}</small>` : '');
        const best = plain.find((p) => p.id === bestPack);
        const rest = plain.filter((p) => p !== best);
        return `${ny?.shopHtml({ list, gm, price, dealCard }) || ''}${deals.map(dealCard).join('')}${special.map((p) => `<div class="sx-wide pack-row ${p.starter ? 'starter' : ''} sx-${esc(p.id)}"${info(p)}>${xOf(p) >= 2 ? deal($t('выгоднее наборов ×{0}', xOf(p))) : ''}${img(p)}<div class="grow"><b>${name(p)}${info(p) ? '<i class="sx-chev" aria-hidden="true">›</i>' : ''}</b>${valueLine(p)}${gm ? sg.mine(p) : p.starter ? $t('<span class="deal hot">один раз</span>') : ''}</div>${price(p)}<span class="sx-perks">${perks(p)}</span></div>`).join('')}
          ${best ? `<div class="sx-feat pack-row best">${deal(`${$t('выгодно')}${bonus(best) > 0 ? ` +${bonus(best)}%` : ''}`)}${pic(best)}<div class="grow"><b>${name(best)}</b>${plus(best)}${first(best)}</div>${price(best)}</div>` : ''}
          <div class="sx-grid two">${rest.map((p) => `<div class="sx-card pack-row">${bonus(p) > 0 ? deal(`+${bonus(p)}%`) : ''}${pic(p)}<b>${name(p)}</b>${plus(p)}${first(p)}${price(p)}</div>`).join('')}</div>`;
      })()}
      <div class="small muted sx-note">${$t('Выгода — по ценам Лавки и круток')}</div>
      ${!IN_TG || S.roster.testPurchases ? $t('<div class="small muted" style="margin-top:8px">Идёт тест: покупка бесплатная, Stars не списываются.</div>') : ''}
    </div>
    ${(() => {
      // п. 12: продавать нечего — панели нет (строку «Лишние осколки появятся…» второй разбор снял); цены за осколок —
      // в окне «?» самой панели (разбор «Лишних осколков» 19.11.2026, п. 5): строкой под панелью их приходилось умножать в уме
      return p2.spareHtml('shop');
    })()}`;
}

// Окно товара Лавки (п. 4 разбора магазина): что получишь, «было → станет» до открытия или звезды, купить или
// «не хватает» с пополнением; карточка тянки — отдельной кнопкой (раньше нажатие по карте открывало только её)
function shopItemHtml(i) {
  const s = S.shop?.slots?.find((x) => x.i === i);
  if (!s) return '';
  const c = S.CARDS[s.id], e = S.me.cards[s.id], rc = `var(--r-${c.rarity})`;
  const open = !!e?.unlocked;
  const need = open ? e.starNeed || 0 : S.roster.rarity[c.rarity].unlock;
  const have = e?.shards || 0, after = have + s.count;
  const done = need && after >= need;
  const goal = !need ? $t('все звёзды собраны') : open ? $t('до звезды {0}', (e.stars || 0) + 1) : $t('до открытия');
  const short = shortBy(s.price);
  return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
    <div class="shi" style="--rc:${rc}">
      <div class="shi-card" data-a="card" data-id="${s.id}">${cardHtml(s.id, { preview: true, big: true })}</div>
      <div class="shi-info">
        <small>${esc(S.roster.rarity[c.rarity].label)} · ${esc(S.VERSES[c.verse]?.name || '')}</small>
        <h2>${esc(c.name)}</h2>
        <span class="shi-get">${ICON.shardOf(rc)}+${s.count} ${pl(s.count, 'осколок', 'осколка', 'осколков')}</span>
        ${need ? `<div class="fg2-prog ${done ? 'done' : ''}" style="--rc:${rc};--pa:${Math.min(1, have / need).toFixed(3)};--pb:${Math.min(1, after / need).toFixed(3)}">
          <div class="row between"><span>${goal}</span><b>${Math.min(have, need)} → ${Math.min(after, need)} / ${need}</b></div>
          <i class="fg2-bar"><i class="was"></i><i class="add"></i></i>
          ${done ? `<em>${open ? $t('Хватит на новую звезду!') : $t('Карта откроется!')}</em>` : ''}</div>` : ''}
      </div>
    </div>
    ${short ? `<button class="btn block shi-buy short" data-a="topUp" data-need="${short}">${$t('Не хватает {0} — пополнить', `${RWS(short)}${fmt(short)}`)}</button>`
      : `<button class="btn primary block shi-buy" data-a="shopBuy" data-i="${s.i}">${s.price ? $t('Купить · {0}', `${RWS(s.price)}${fmt(s.price)}`) : $t('Забрать даром')}</button>`}
    <button class="btn block shi-more" data-a="card" data-id="${s.id}">${$t('Карточка тянки')}</button>`;
}

// Ряд разделов магазина: подсвечен раздел, который сейчас под рядом (один наблюдатель на страницу, без своего цикла кадров).
// Наблюдатель — свойство самой функции: объявления функций поднимаются, и render может звать её когда угодно
function shopNavWatch(off = false) {
  shopNavWatch.obs?.disconnect(); shopNavWatch.obs = null;
  shopNavWatch.seen?.disconnect(); shopNavWatch.seen = null;
  shopNavWatch.skin?.disconnect(); shopNavWatch.skin = null;
  const c = $('#content'), nav = c?.querySelector('.shop-nav');
  if (off || !nav) return;
  if (!('IntersectionObserver' in window)) { if (dealsNew().length) dealSeen(dealsNew()); return; } // не узнать, что на экране, — открыл магазин, значит видел
  // карточка новой акции на экране (её шапка видна на 60%) — акция просмотрена: «+N» на «Магазине» и «Искрах» гаснет (dealSeen)
  if (dealsNew().length) {
    shopNavWatch.seen = new IntersectionObserver((list) => {
      // isIntersecting — «хоть краем на экране» (и в первом вызове сразу после observe), долю проверяем сами
      const ids = list.filter((x) => x.isIntersecting && x.intersectionRatio >= 0.59).map((x) => x.target.closest('[data-deal]')?.dataset.deal).filter(Boolean);
      if (ids.length) dealSeen(ids);
    }, { root: c, threshold: 0.6 });
    c.querySelectorAll('.sx-dealc[data-deal] .sx-dhero').forEach((el) => shopNavWatch.seen.observe(el));
  }
  // полка нарядов на экране (на 60%) — новые наряды просмотрены: «+N» на «Нарядах» гаснет, «новый» на плитках — со следующей сборки
  const shelf = c.querySelector('#sh-skins .sk-row');
  if (shelf && skins?.newCount()) {
    shopNavWatch.skin = new IntersectionObserver((list) => {
      if (list.some((x) => x.isIntersecting && x.intersectionRatio >= 0.59) && skins.markSeen()) { dealBadgeSync(); shopNavWatch.skin?.disconnect(); }
    }, { root: c, threshold: 0.6 });
    shopNavWatch.skin.observe(shelf);
  }
  const order = ['lavka', 'skins', 'mythic', 'tickets', 'stars'], seen = {};
  shopNavWatch.obs = new IntersectionObserver((list) => {
    list.forEach((x) => { seen[x.target.id.slice(3)] = x.isIntersecting; });
    const k = order.find((sec) => seen[sec]);
    if (k) nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === k));
  }, { root: c, rootMargin: '-64px 0px -55% 0px' });
  order.forEach((k) => { const el = document.getElementById(`sh-${k}`); if (el) shopNavWatch.obs.observe(el); });
}

async function loadShop() {
  try { S.shop = await api('shop'); render(S.tab === 'shop'); } catch {}
}

// ---------- Профиль ----------
function profilePage() {
  if (S.profTab === 'friends') return p2.profileTabs() + p2.friendsPage();
  if (S.profTab === 'leaders') return p2.profileTabs() + p2.leadersPage();
  return p2.profileTabs() + myProfilePage();
}

const PI = (n) => `<img class="pi-img" src="/visuals/profile/${n}.webp" alt="" draggable="false">`;
// Фон профиля (паспорт) и витрина из набора акции (26.11.2026, PROFILE_BGS / SHOWCASES в cosmetics.js): класс pp-bg / pv-st и
// картинка переменной (--ppbg: свой профиль 3:4, --ppbg-sq: карточка игрока 1:1; --pvst — витрина, места карт те же). Стили —
// блок GOTH26 в конце skin.css. Карточка игрока (phase2.js) берёт их же через ctx
const LOOK_KIND = { bg: PROFILE_BGS, stage: SHOWCASES };
const lookOf = (k, kind) => (k && Object.hasOwn(LOOK_KIND[kind], k) ? LOOK_KIND[kind][k] : null);
const lookCls = (k, kind) => (lookOf(k, kind) ? (kind === 'bg' ? ' pp-bg' : ' pv-st') : '');
const lookStyle = (k, kind) => { const l = lookOf(k, kind); if (!l) return '';
  return kind === 'bg' ? ` style="--ppbg:url('${l.img}');--ppbg-sq:url('${l.sq || l.img}')"` : ` style="--pvst:url('${l.img}')"`; };
function myProfilePage() {
  const m = S.me;
  if (!S.ref) loadRef(!!S.pv); // и для соседней страницы листания (тихо): ответ меняет только панель на экране профиля
  const st = m.stats;
  const owned = S.roster.cards.filter((c) => !c.special && m.cards[c.id]?.unlocked).length;
  const total = S.roster.cards.filter((c) => !c.special).length;
  const ref = S.ref;
  const isl = m.island;
  const winP = st.battles ? Math.round((st.wins / st.battles) * 100) : 0;
  const ring = (p, inner, cls = '') => `<span class="ps-ring${cls ? ` ${cls}` : ''}" style="--p:${Math.max(0, Math.min(1, p)).toFixed(3)}"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="19"/><circle class="val" cx="22" cy="22" r="19"/></svg><b>${inner}</b></span>`;
  // at — куда ведёт плитка (второй разбор профиля, п. 7): атрибуты data-a; у нажимаемой — класс ps-go
  const tile = (ic, val, label, at = '') => `<div class="ps-tile${at ? ' ps-go' : ''}"${at}><i class="ps-ic">${ic}</i><b>${val}</b><small>${label}</small></div>`;
  const tierN = m.level >= 30 ? 4 : m.level >= 20 ? 3 : m.level >= 10 ? 2 : m.level >= 5 ? 1 : 0;
  // статистика — два ряда (17.11.2026, «а что все таки на счет статистики что лучше всего подойдет» → «давай»): бои — арена,
  // лучшая серия, Испытания (высшая пройденная ступень, me.trials.best); коллекция — коллекция, Legendary и Mythic кольцами
  // «открыто / всего» (голое «0 Mythic» читалось провалом). Трофеи и уровень — в паспорте
  const top = { legendary: [0, 0], mythic: [0, 0] };
  for (const c of S.roster.cards) if (!c.special && c.rarity in top) { top[c.rarity][1]++; if (m.cards[c.id]?.unlocked) top[c.rarity][0]++; }
  const tb = m.trials?.best || 0; // плитка «Испытания»; с Бездной (03.12.2026) вместо неё — лучшая неделя Бездны звёздами и победы
  // второй разбор профиля (17.11.2026); ближайший титул под плашкой убран («и это убери ваще»)
  // п. 2 — сезон: пропуск, сколько осталось, есть что забрать; нажатие — окно сезона
  const sn = m.season;
  const seasonRow = sn ? (() => {
    const ms = sn.endsAt - now(), d = Math.floor(ms / 864e5);
    const into = sn.tier >= sn.tiers ? sn.perTier : Math.max(0, sn.points - sn.tier * sn.perTier);
    const p = Math.min(1, into / (sn.perTier || 1));
    return `<button class="panel pse" data-a="seasonOpen"><img class="pse-ic" src="${seasonLook(sn.id).emblem}" alt="" aria-hidden="true"><span class="grow"><b>${$t('Сезон {0}', sn.id)} <small>${$t('пропуск {0}/{1}', sn.tier, sn.tiers)}</small></b><span class="pse-bar"><i style="--p:${p.toFixed(3)}"></i></span>${ms > 0 ? `<small class="pse-left">${$t('ещё {0}', d >= 1 ? `${d} ${pl(d, 'день', 'дня', 'дней')}` : fmtLeft(ms))}</small>` : ''}</span>${sn.claimable ? `<em class="pse-get">${$t('забрать {0}', sn.claimable)}</em>` : ''}<i class="pse-go" aria-hidden="true">›</i></button>`;
  })() : '';
  // п. 8 — «в игре с …»
  // дни — по календарю (пришёл вчера вечером — сегодня второй день, а не «1 день» по суткам)
  const since = m.createdAt ? (() => { const d0 = new Date(m.createdAt), d1 = new Date(now()); d0.setHours(0, 0, 0, 0); d1.setHours(0, 0, 0, 0);
    const dd = Math.max(1, Math.round((d1 - d0) / 864e5) + 1);
    return `<div class="ps-since">${$t('в игре с {0} · {1} {2}', new Date(m.createdAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }), dd, pl(dd, 'день', 'дня', 'дней'))}</div>`; })() : '';
  return `
    <div class="panel pp2${lookCls(m.profile.bg, 'bg')}"${lookStyle(m.profile.bg, 'bg')}>
      <button class="pp2-edit" data-a="profEdit" aria-label="${$t('Изменить профиль')}"><svg viewBox="0 0 24 24"><path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/></svg></button>
      <div class="pp2-top">
        <div class="prof-ava tier-${tierN}${frameCls(m.profile.frame)}" data-a="${myAva().photo ? 'profEdit' : 'pickAvatar'}"><i class="prof-ring" aria-hidden="true"></i>${frameFx(m.profile.frame)}${playerAvaCard(myAva(), { anim: true, noVerse: true })}<b class="lvl-badge">${m.level}</b></div>
        <div class="grow pp2-info${m.champ ? ' pp2-champ' : ''}">
          <div class="pp2-nick ${m.profile.nickColor ? 'nick-color' : ''}">${esc(m.nick)}</div>
          ${m.champ ? '<div class="pp2-trow">' : ''}<button class="pp2-tbtn" data-a="pickTitle" aria-label="${$t('Титул')}: ${esc(m.profile.titleName)}">${titlePlate(m.profile.title, esc(m.profile.titleName))}</button>${m.champ ? `${champTag(true)}</div>` : ''}
          <button class="pp2-lvlbtn" data-a="levelInfo" aria-label="${$t('Что дают уровни')}">
            <div class="pp2-lvl"><img src="/visuals/icons/level.webp?v=1" alt=""><b>${$t('Уровень {0}', m.level)}</b><i class="pp2-go" aria-hidden="true">›</i></div>
            <div class="pp2-xp"><div class="pp2-bar"><i style="--p:${Math.min(1, m.xp / m.xpNeed).toFixed(3)}"></i></div><small>${m.xp}/${m.xpNeed}</small></div>
            ${levelGoal(m)}
          </button>
        </div>
      </div>
      ${m.guild ? p2.guildTag(m.guild, 'data-a="tab" data-t="guild"') : ''}
      <div class="pp2-cup" data-a="islandMap" style="--isl:url('/islands/${fx.islandScene(isl.index).id}.webp?v=${fx.islandV(fx.islandScene(isl.index).id)}')">
        <span class="pp2-cup-hop"><img class="pp2-cup-ic" src="/visuals/icons/trophy.webp?v=2" alt=""></span>
        <div class="grow pp2-cup-main">
          <div class="pp2-cup-n"><b>${fmt(m.trophies)}</b><small>${$t('трофеев')}</small><small class="best">${$t('лучшие {0}', fmt(st.best))}</small></div>
          <div class="pp2-cup-bar"><i style="--p:${isl.next ? Math.max(0, Math.min(1, (m.trophies - isl.from) / (isl.next.from - isl.from))).toFixed(3) : 1}"></i></div>
          <div class="pp2-cup-isl"><span>${esc(isl.name)}</span>${isl.next ? `<em>${$t('{0} · ещё {1}', esc(isl.next.name), fmt(isl.next.from - m.trophies))}</em>` : $t('<em>последний остров</em>')}</div>
        </div>
      </div>
      <div class="pp2-soc"><button class="pp2-chip like" data-a="profLikes" aria-label="${$t('лайки')}: ${fmt(m.likes || 0)}">${ICI('like')}<b>${fmt(m.likes || 0)}</b></button><span class="pp2-chip pow">${ICON.spark}<b>${$t('сила {0}', fmt(m.power || 0))}</b></span>${profRank()}</div>
      <div class="pp2-acts"><button class="pp2-share" data-a="shareProfile">${SHARE_UP}<span>${$t('Поделиться')}</span></button><button class="pp2-peek" data-a="playerOpen" data-id="${m.id}">${$t('Как видят другие')}<i aria-hidden="true">›</i></button></div>
    </div>
    <div class="panel pv2">
      <h3>${$t('Витрина')} <small>${$t('видят все, кто открывает твой профиль')}</small></h3>
      <div class="pv2-stage pv2-moon${lookCls(m.profile.stage, 'stage')}"${lookStyle(m.profile.stage, 'stage')}>${[0, 1, 2].map((i) => `<div class="pv2-slot s${i}" data-a="showcaseSlot" data-i="${i}">${m.profile.showcase[i] ? `<div class="pv2-fl">${cardHtml(m.profile.showcase[i], { noVerse: true })}</div>` : '<div class="slot-empty">+</div>'}<img class="pv2-ped" src="/visuals/profile/${i === 1 ? 'ped-gold' : 'ped'}.webp" alt="" aria-hidden="true"></div>`).join('')}</div>
      <div class="pv2-foot">${m.profile.showcase.filter(Boolean).length < 3 || scHintOn() ? `<div class="small muted pv2-hint">${$t('Нажми на карту, чтобы поставить другую')}</div>` : ''}<button class="pv2-best" data-a="showcaseBest">${$t('Поставить лучших')}</button></div>
    </div>
    ${seasonRow}
    <div class="panel ps2">
      <h3>${$t('Статистика')}</h3>
      <div class="ps-grid">
        ${tile(ring(winP / 100, `${winP}%`), `${st.wins} / ${st.battles}`, $t('побед на арене'), ' data-a="battleHistory"')}
        ${tile('<img class="pi-img" src="/visuals/icons/flame.webp?v=2" alt="">', st.bestStreak, $t('лучшая серия'), ` data-a="profTip" data-tip="${esc($t('Больше всего побед подряд'))}"`)}
        ${m.abyss?.on
    ? tile('<img class="pi-img" src="/visuals/icons/star-gold.webp?v=1" alt="">', st.abyssBest ? `${st.abyssBest} <span class="ps-u">/ ${m.abyss.max}</span>` : '—', $t('Бездна · побед {0}', fmt(st.abyssWins || 0)).replace(/ (?=\S+$)/, '\u00a0'), ' data-a="abyssOpen"')
    : tile('<img class="pi-img" src="/visuals/icons/boss-move.webp?v=1" alt="">', tb ? `${STEP_R[tb - 1]} <span class="ps-u">${$t('ступень')}</span>` : '—', $t('Испытания · побед {0}', fmt(st.trialWins || 0)), ' data-a="trialsOpen"')}
        ${tile(ring(total ? owned / total : 0, `${Math.round(total ? (owned / total) * 100 : 0)}%`), `${owned} / ${total}`, $t('коллекция'), ' data-a="tab" data-t="collection" data-col="cards"')}
        ${tile(ring(top.legendary[1] ? top.legendary[0] / top.legendary[1] : 0, '<img class="ps-ri" src="/visuals/icons/rarity-legendary.webp?v=1" alt="">', 'ps-leg'), `${top.legendary[0]} / ${top.legendary[1]}`, 'Legendary', ' data-a="profTop"')}
        ${tile(ring(top.mythic[1] ? top.mythic[0] / top.mythic[1] : 0, '<img class="ps-ri" src="/visuals/icons/rarity-mythic.webp?v=1" alt="">', 'ps-myth'), `${top.mythic[0]} / ${top.mythic[1]}`, 'Mythic', ' data-a="profTop"')}
      </div>
      ${since}
    </div>
    ${versePanel()}
    ${inviteHtml(ref)}
    ${m.admin ? `<div class="panel adm-plate"><h3>${$t('Админка')}</h3><div class="small muted" style="margin-bottom:8px">${$t('Выдать игроку ресурс: искры, крутки, тянок, рамки, пропуск, Блеск. Всё пишется в журнал.')}</div><button class="btn primary block" data-a="admOpen">${$t('Открыть админку')}</button></div>` : ''}
    ${!IN_TG ? `<div class="panel"><h3>${$t('Тестовый режим')}</h3><div class="small muted" style="margin-bottom:8px">${$t('Открыто не в Telegram. Можно подкинуть себе ресурсов и переключить игрока (например, чтобы проверить рефералку).')}</div>
      <div class="btns"><button class="btn" data-a="devGrant" data-k="iskry">${$t('+10 000 искр')}</button><button class="btn" data-a="devGrant" data-k="verse">${$t('+10 круток баннера')}</button><button class="btn" data-a="devGrant" data-k="frames">${$t('+рамки')}</button></div>
      <button class="btn block" style="margin-top:8px" data-a="devSwitch">${$t('Другой игрок')}</button></div>` : ''}`;
}

// второй разбор профиля (17.11.2026), п. 1: место в рейтинге трофеев — фишкой в паспорте (данные — запрос «rank», как у плашки
// на арене: не чаще раза в 30 секунд и заново, когда изменились трофеи); нажатие — «Лидеры»
function profRank() {
  const r = S.rank;
  // спрятанная страница листания (S.pv) по возрасту место не обновляет (её собирают после каждого свайпа) — обновит открытая
  const stale = !r || (!r.failed && (r.value !== S.me.trophies || (!S.pv && now() - r.at > 30000)));
  if (stale && !S.rankLoading) { // и для соседней страницы листания (S.pv): перерисовка — только если профиль на экране
    S.rankLoading = true;
    api('rank', {}, { silent: true })
      .then((d) => { S.rank = { ...d, at: now() }; })
      .catch(() => { S.rank = { failed: true, at: now() }; })
      .finally(() => { S.rankLoading = false; if (S.tab === 'profile' && S.profTab !== 'friends' && S.profTab !== 'leaders' && !S.battle) render(false, true); }); // тихо: место то же — экран не собирается заново (после листания — без повторных анимаций появления)
  }
  const p = r && !r.failed && r.place !== undefined ? r : null;
  if (!p) return '';
  return `<button class="pp2-chip rank" data-a="profLeaders"><i class="pp2-md" aria-hidden="true">${ICI(p.place <= 3 ? `place-${p.place}` : 'trophy')}</i><b>${$t('{0}-е', fmt(p.place))}</b>${p.place < 1000 ? `<small>${$t('из {0}', fmt(p.total))}</small>` : ''}</button>`;
}
const SHARE_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5.5 12.5v6A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-6"/></svg>';
// п. 3: последние бои — окно по плитке «победы / бои» (сервер: battles/history, бои за 14 дней)
function battleHistoryHtml(items) {
  // Бездна (03.12.2026): зал и половина, соперница — злодей (b.queen) или отряд (b.opp.name)
  const kind = (b) => (b.kind === 'abyss' ? `${$t('Бездна · этаж {0} · зал {1}', STEP_R[Math.floor(((b.room || 1) - 1) / 3)], (((b.room || 1) - 1) % 3) + 1)}${b.half !== null && b.half !== undefined ? ` · ${$t('половина {0}', b.half + 1)}` : ''}`
    : b.kind === 'trial' ? $t('Испытание · ступень {0}', b.step || '?') : b.kind === 'raid' ? $t('Рейд · урон {0}', fmt(b.pts || 0)) : b.kind === 'pvp' ? $t('живой бой с другом')
    : b.kind === 'friend' ? $t('бой с другом') : b.kind === 'bot' ? `${$t('арена')} · ${$t('тренировка')}` : $t('арена'));
  const boss = (b) => (b.kind === 'trial' || b.kind === 'abyss' || b.kind === 'raid') && !!b.queen;
  const who = (b) => (boss(b) ? esc(S.CARDS[b.queen]?.name || '—') : esc(b.opp?.name || '—'));
  const ava = (b) => (boss(b) && S.CARDS[b.queen] ? avatarHtml(b.queen)
    : b.opp?.id ? playerAva({ id: b.opp.id, photo: b.opp.photo, avatar: b.opp.avatar, avatarAlt: b.opp.avatarAlt }) : `<i class="bh-bot">${ICI('swords')}</i>`);
  const res = (b) => (b.win ? $t('победа') : b.reason === 'surrender' ? $t('сдача') : $t('поражение'));
  const delta = (b) => (b.delta ? `<b class="bh-d ${b.delta > 0 ? 'up' : 'down'}">${b.delta > 0 ? '+' : '−'}${Math.abs(b.delta)}</b>` : '');
  const wins = items.filter((b) => b.win).length;
  return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Последние бои')}</h2>
    ${items.length ? `<div class="bh-sum">${$t('побед {0} из {1}', wins, items.length)}</div>
    <div class="bh-list">${items.map((b, k) => `<div class="bh ${b.win ? 'win' : 'loss'}" style="--k:${Math.min(k, 12)}"><span class="bh-ava">${ava(b)}</span>
      <div class="grow"><b>${who(b)}</b><small>${kind(b)} · ${$t('{0} назад', fmtLeft(Math.max(60e3, now() - b.at)))}</small></div>
      <span class="bh-r"><em>${res(b)}</em>${delta(b)}</span></div>`).join('')}</div>`
    : `<div class="bh-empty">${$t('Здесь будут твои бои за последние 14 дней')}</div>`}`;
}

// п. 4 разбора профиля (17.11.2026): «Позови друга» в профиле — плашкой (кто что получит, «Позвать друга» и строка «Награды
// за друзей»: активных и ближайшая награда); условия, дорожка наград и приглашённые — в окне refRewardsHtml (было ~970 px)
// Панель «Позови друга» в профиле. Ссылка для друзей (S.ref) приходит после первого показа профиля: loadRef меняет только
// содержимое этой панели (inviteInner), а не всю страницу (20.11.2026, «когда вкладку профиля открываешь тряска идет»)
const inviteHtml = (ref) => `<div class="panel inv2">${inviteInner(ref)}</div>`;
function inviteInner(ref) {
  return `<div class="inv2-head"><img src="/visuals/mascot-welcome.webp?v=2" alt="" width="512" height="468"><div class="grow"><h3>${$t('Позови друга')}</h3><p>${$t('Играйте вместе — награды получите оба')}</p>${ref?.founders ? `<span class="inv2-x">${$t('Сезон основателей · награды ×{0}', ref.mult)}</span>` : ''}</div></div>
      <div class="inv2-rw">
        <div class="inv2-col"><small>${$t('Другу сразу')}</small><div class="inv2-chips"><span>${RW('ticket-verse')}×10</span><span>${RWS(500)}500</span></div></div>
        <div class="inv2-col me"><small>${$t('Тебе за каждого')}</small><div class="inv2-chips"><span>${RWS(ref ? ref.perActive.iskry * ref.mult : 1000)}${ref ? fmt(ref.perActive.iskry * ref.mult) : '1 000'}</span><span>${ICON.shardOf(fx.RARITY_COLOR.epic)}Epic${ref && ref.mult > 1 ? ` ×${ref.mult}` : ''}</span>${ref?.perActive.essence ? `<span class="inv2-ess">${ICON.essence}${ref.perActive.essence * ref.mult}</span>` : ''}</div></div>
      </div>
      <button class="btn primary block inv2-go" data-a="shareRef">${$t('Позвать друга')}</button>
      ${refMore(ref)}`;
}
function refMore(ref) {
  const next = ref?.tiers.find((t) => !t.done);
  const sub = ref ? (next ? $t('активных {0} · дальше: {1} — ещё {2}', ref.actives, esc(next.text), next.n - ref.actives) : $t('активных {0} · все награды получены', ref.actives)) : '';
  return `<button class="inv2-more" data-a="refRewards"><img src="/visuals/icons/friends.webp?v=2" alt="" aria-hidden="true"><span class="grow"><b>${$t('Награды за друзей')}</b>${sub ? `<small>${sub}</small>` : ''}</span><i aria-hidden="true">›</i></button>`;
}
function refRewardsHtml() {
  const ref = S.ref;
  return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Награды за друзей')}</h2>
    <div class="inv2s">
      <div class="inv2-cond">${ref?.activation.trophies ? `${$t('Друг засчитывается, когда дойдёт до острова «{0}» ({1} {2}) и поиграет {3} {4}', esc(ref.activation.islandName), fmt(ref.activation.trophies), pl(ref.activation.trophies, 'кубок', 'кубка', 'кубков'), ref.activation.days, pl(ref.activation.days, 'разный день', 'разных дня', 'разных дней'))}` : `${$t('Друг засчитывается, когда сыграет {0} боёв за {1} дня', ref?.activation.battles ?? 10, ref?.activation.days ?? 3)}`}</div>
      ${ref ? (() => {
        const ic = (t) => /эссенц|essence/i.test(t) ? `<i class="ir-ess">${ICON.essence}</i>` : /крут|pull/i.test(t) ? RW('ticket-verse') : /Legendary/.test(t) ? RW('chest-3') : /рамк|frame/i.test(t) ? IC('toast-frame') : /Mythic/.test(t) ? RW('mythic') : /Основательниц|Founder/i.test(t) ? IC('founder') : /ник|nickname/i.test(t) ? IC('toast-nick') : RW('medal');
        const nextI = ref.tiers.findIndex((t) => !t.done);
        return `<div class="inv2-sum"><img src="/visuals/icons/friends.webp?v=2" alt=""><div class="grow"><b>${ref.actives}</b><span>${pl(ref.actives, 'активный друг', 'активных друга', 'активных друзей')}</span></div><small>${$t('всего приглашено&nbsp;{0}', ref.friends.length)}</small></div>
        <div class="inv2-road">${ref.tiers.map((t, i) => `<div class="ir ${t.done ? 'done' : ''} ${i === nextI ? 'next' : ''}">
          <i class="ir-n">${t.n}</i><span class="ir-ic">${ic(t.text)}</span>
          <div class="grow"><b>${esc(t.text)}</b><small>${t.done ? $t('получено') : i === nextI ? `${$t('ещё {0} {1}', t.n - ref.actives, pl(t.n - ref.actives, 'друг', 'друга', 'друзей'))}` : `${t.n} ${pl(t.n, 'друг', 'друга', 'друзей')}`}</small></div>
          ${t.done ? '<span class="ir-ok">✓</span>' : ''}</div>`).join('')}</div>
        ${ref.friends.length ? `<div class="inv2-fr">${ref.friends.map((f) => `<div class="task"><div class="grow">${esc(f.nick)}<div class="small muted">${f.state === 'done' ? $t('засчитан') : f.state === 'pending' ? `${$t('награда через {0}', fmtLeft(f.rewardAt - now()))}` : (ref.activation.trophies ? `${$t('кубки {0}/{1} · дни {2}/{3}', fmt(f.trophies ?? 0), fmt(ref.activation.trophies), f.days, ref.activation.days)}` : `${$t('бои {0}/{1} · дни {2}/{3}', f.battles, ref.activation.battles, f.days, ref.activation.days)}`)}</div></div></div>`).join('')}</div>` : ''}`;
      })() : ''}
      <button class="btn block inv2-copy2" data-a="copyRef">${$t('Скопировать ссылку')}</button>
    </div>`;
}
// подсказка витрины (п. 9): пока есть пустое место или витрину ни разу не меняли — как подсказка «Команды» (tmHint)
const scHintKey = () => `uwuScHint:${S.me.id}`;
const scHintOn = () => { try { return localStorage.getItem(scHintKey()) !== '1'; } catch { return false; } };
const scHintOff = () => { try { localStorage.setItem(scHintKey(), '1'); } catch {} };
// что открывается на уровнях — общий список окна «Уровни» и цели в паспорте
function levelSteps() {
  const tradeLvl = S.roster.trade?.minLevel || 10;
  return [
    { lv: 5, ring: 1, t: $t('Новое кольцо аватара'), s: $t('светлое сияние вокруг карты-аватара') },
    { lv: tradeLvl, t: $t('Обмен осколками с друзьями'), s: $t('ещё нужна неделя дружбы и 2-й остров у обоих') },
    { lv: 10, ring: 2, t: $t('Кольцо ярче'), s: $t('сиреневое сияние') },
    { lv: 20, ring: 3, t: $t('Золотое кольцо'), s: $t('золото с розовым') },
    { lv: 30, ring: 4, t: $t('Кольцо легенды'), s: $t('самое яркое, переливается') },
  ].sort((a, b) => a.lv - b.lv);
}
// п. 8: цель уровня в паспорте — номер уровня и что на нём откроется («≈ N побед» убрано: «и это убери ваще», 17.11.2026)
function levelGoal(m) {
  const st = levelSteps().find((x) => x.lv > m.level);
  return st ? `<span class="pp2-goal"><b>${st.lv}</b><span>${st.t}</span></span>` : '';
}

// Награда за новый уровень — как levelReward на сервере (config.js; 17.11.2026, повышена 26.11.2026 и 05.12.2026): искры
// iskryBase + iskryPerLevel × уровень; на каждом ticketEvery-м — ступень: с `step` (сервер с 05.12.2026) искры step.iskry ×
// уровень, крутки баннера и тянка сундука chestEvery-х растут с уровнем; без step — tickets круток, на chestEvery-м сундук
// `chest`. Старый сервер без levelRewards — наград нет; без iskryBase и tickets (сервер до 26.11.2026) — 0 и 1 крутка, как там.
function levelReward(L) {
  const R = S.roster.levelRewards;
  if (!R || !(L >= 2)) return null;
  const G = R.step, r = { iskry: (R.iskryBase || 0) + R.iskryPerLevel * L };
  if (L % R.ticketEvery) return r;
  const tens = Math.floor(L / R.chestEvery);
  if (G) r.iskry = G.iskry * L;
  if (L % R.chestEvery === 0) {
    Object.assign(r, R.chest);
    if (G) {
      let rarity = R.chest.pick.rarity;
      for (const [at, x] of Object.entries(G.pick || {})) if (L >= Number(at)) rarity = x;
      Object.assign(r, { ticketsVerse: R.chest.ticketsVerse + G.chest * (tens - 1), pick: { ...R.chest.pick, rarity } });
    }
  } else r.ticketsVerse = (R.tickets || 1) + (G ? G.tickets * tens : 0);
  return r;
}
// значок тянки «на выбор»: Mythic — сердце, Epic и Legendary — их сундуки, остальное — открытый сундук
function pickIcon(rar) {
  return IC(rar === 'mythic' ? 'mythic-heart' : `chest-${rar === 'epic' || rar === 'legendary' ? rar : 'open'}`);
}
// награда фишками со значками: искры по сумме, билеты баннера, тянка на выбор — сундуком
function levelRewardPills(r) {
  if (!r) return [];
  const out = [];
  if (r.iskry) out.push(`${RWS(r.iskry)}${fmt(r.iskry)}`);
  if (r.ticketsVerse) out.push(`${RW('ticket-verse')}×${r.ticketsVerse}`);
  if (r.essence) out.push(`${ICON.essence}${fmt(r.essence)}`); // награды за титулы (18.11.2026): эссенция и Mythic на выбор
  if (r.pick) out.push(`${pickIcon(r.pick.rarity)}${$t('{0} на выбор', S.roster.rarity[r.pick.rarity].label)}`);
  return out;
}

// Окно «Уровень» (разбор 17.11.2026): опыт до следующего и откуда он берётся, ниже — дорожка уровней: у каждого награда (искры,
// билет, сундук) и что открывается (кольцо — на своей карте-аватаре, обмен). Пройденные — с галочкой (последние два), следующий —
// подсвечен, дальше — круглые уровни до 30-го (после 30-го — ещё на два шага вперёд).
function levelInfoHtml() {
  const m = S.me;
  const X = S.roster.xp || { battle: 10, win: 10, perLevel: 50 };
  const left = m.xpNeed - m.xp;
  const perks = levelSteps();
  const nextL = m.level + 1;
  const top = Math.max(30, Math.ceil(nextL / 5) * 5 + 10);
  const milestones = [];
  for (let L = 5; L <= top; L += 5) milestones.push(L);
  const done = milestones.filter((L) => L <= m.level).slice(-2);
  const levels = [...new Set([...done, nextL, ...milestones.filter((L) => L > m.level)])].sort((x, y) => x - y);
  const ava = (tier) => `<span class="lvr-ava prof-ava tier-${tier}"><i class="prof-ring" aria-hidden="true"></i>${playerAvaCard(myAva(), { preview: true, noVerse: true })}</span>`;
  const row = (L, k) => {
    const st = L <= m.level ? 'done' : L === nextL ? 'next' : '';
    const pills = levelRewardPills(levelReward(L));
    const ps = perks.filter((x) => x.lv === L);
    const n = L - m.level;
    // у пройденных — «пройден», не «получено»: тем, кто взял уровень до наград за уровни (17.11.2026), они не выдавались
    const when = st === 'done' ? $t('пройден') : st === 'next' ? $t('следующий уровень') : `${$t('через {0} {1}', n, pl(n, 'уровень', 'уровня', 'уровней'))}`;
    return `<div class="lvr ${st}" style="--k:${k}"><i class="lvr-n">${L}</i><div class="lvr-body">
      <div class="lvr-top"><span class="lvr-when">${when}</span>${st === 'done' ? `<span class="lvi-ok">${CHECK_SVG}</span>` : ''}</div>
      ${pills.length ? `<div class="lvr-pills">${pills.map((p) => `<span>${p}</span>`).join('')}</div>` : ''}
      ${ps.map((x) => `<div class="lvr-perk"><span class="lvr-pic">${x.ring ? ava(x.ring) : '<img src="/visuals/icons/trade.webp?v=2" alt="">'}</span><div class="grow"><b>${x.t}</b><small>${x.s}</small></div></div>`).join('')}
    </div></div>`;
  };
  return `<button class="x" data-a="closeSheet">${ICON.close}</button>
    <div class="lvi-head"><img src="/visuals/icons/level-lg.webp?v=2" alt="" width="600" height="600"><b class="d${String(m.level).length}">${m.level}</b><div><span class="lvi-lbl">${$t('Твой уровень')}</span><h2>${$t('Уровень {0}', m.level)}</h2></div></div>
    <div class="lvi-xp"><div class="row between"><span>${$t('Опыт')}</span><b>${m.xp} / ${m.xpNeed}</b></div>
      <div class="pp2-bar"><i style="--p:${Math.min(1, m.xp / m.xpNeed).toFixed(3)}"></i></div>
      <small>${$t('До {0}-го уровня ещё {1} опыта', nextL, left)}</small></div>
    <div class="lvi-how"><span><b>+${X.battle}</b> ${$t('за любой бой')}</span><span><b>+${X.win}</b> ${$t('ещё за победу')}</span></div>
    <h3 class="lvi-h">${$t('Награды за уровни')}</h3>
    <div class="lvi-road">${levels.map(row).join('')}</div>`;
}

// Окно «Профиль» («Изменить профиль»): ник, аватар, титул, рамка. 26.11.2026 переоформлено (хозяин игры: «давай этот раздел
// красивее оформим в подходящей стилистике»; из трёх вариантов снимками выбрал «Витрины») в рисовке окон 19–20.11: заголовок
// .qt-head, блоки в рамке тушью, нарисованные значки набора (toast-nick / toast-avatar / toast-title / toast-frame — те же, что у
// плашек «Ник сохранён» и др.). Ник меняется на месте: счётчик знаков, «Сохранить» горит, только когда ник другой, цена смены —
// на кнопке. У аватара, рамки и титула — по витрине с ними самими. Выбор, открытый отсюда, возвращает обратно в окно (S.peBack) —
// и после выбора, и по крестику. Движения нет (блок PROF26 в конце skin.css)
const PE_PIC = { nick: 'toast-nick', avatar: 'toast-avatar', title: 'toast-title', frame: 'toast-frame', bg: 'picture', stage: 'toast-showcase' };
const pePic = (k) => `<img class="pe-pic" src="/visuals/icons/${PE_PIC[k]}.webp?v=1" alt="" width="160" height="160" decoding="async">`;
// сколько ждать следующей смены ника, мс (первая — сразу; дальше не чаще раза в nickChangeDays, как на сервере, setNick)
function peNickWait() {
  const p = S.me.profile;
  return p.nickChanges ? Math.max(0, (p.nickChangedAt || 0) + S.roster.profile.nickChangeDays * 864e5 - now()) : 0;
}
function peNickNote() {
  const pr = S.roster.profile, wait = peNickWait();
  if (!S.me.profile.nickChanges) return $t('Первая смена бесплатная.');
  if (wait > 0) { const d = Math.ceil(wait / 864e5); return $t('Сменить снова можно через {0} {1}.', d, pl(d, 'день', 'дня', 'дней')); }
  return $t('Смена стоит {0} {1}, не чаще раза в {2} {3}.', pr.nickChangeCost, pl(pr.nickChangeCost, 'искру', 'искры', 'искр'), pr.nickChangeDays, pl(pr.nickChangeDays, 'день', 'дня', 'дней'));
}
function profEditHtml() {
  const m = S.me, p = m.profile;
  const wait = peNickWait() > 0;
  const cost = p.nickChanges ? S.roster.profile.nickChangeCost : 0;
  const photoOn = !!m.photo && p.avaTg !== false;
  const frN = p.frames.length;
  // карта без подписей карты: в витрине аватара — сама карта, в витрине рамки — как тебя видят другие (с фото, если оно
  // показывается). Кольца уровня и частиц рамки здесь нет, свечение и блик редкости стоят — в окне ничего не крутится
  const card = (who, cls, framed) => `<span class="pe-card prof-ava fr-prev${framed ? frameCls(p.frame) : ''} ${cls}" aria-hidden="true">${playerAvaCard(who, { preview: true, noVerse: true })}</span>`;
  const tile = (a, k, label, pv, val, sub = '', cls = '') => `<button class="pe-tile${cls ? ` ${cls}` : ''}" data-a="${a}" data-pe="${k}"><span class="pe-tl-h">${pePic(k)}<span>${label}</span></span><span class="pe-tl-pv">${pv}</span>${val ? `<b>${val}</b>` : ''}${sub ? `<small>${sub}</small>` : ''}<em class="pe-tl-go">${$t('Сменить')}<i class="pe-go" aria-hidden="true">›</i></em></button>`;
  const noFrame = '<img class="pe-tl-nofr" src="/visuals/icons/toast-frame.webp?v=1" alt="" width="160" height="160" decoding="async">';
  const tg = m.photo ? `<section class="pe-b pe-list"><button class="pe-r" data-a="toggleAvaTg" data-pe="tg" role="switch" aria-checked="${photoOn}"><i class="pe-ric pe-tgava">${playerAva({ id: m.id, photo: m.photo, avatar: p.avatar })}</i><span class="grow"><small>${$t('Фото из Telegram')}</small><b>${photoOn ? $t('показывать') : $t('не показывать')}</b></span><i class="pe-sw${photoOn ? ' on' : ''}" aria-hidden="true"><i></i></i></button></section>` : '';
  return `<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><div class="qt-head"><h2>${$t('Профиль')}</h2></div>
    <section class="pe-b pe-nk" data-pe="nick"><label class="pe-h" for="nickin">${pePic('nick')}<span>${$t('Ник')}</span></label>
      <div class="pe-nkrow"><span class="pe-fld"><input class="field pe-in" id="nickin" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" value="${esc(m.nick)}"${wait ? ' disabled' : ''}><small id="pe-cnt">${m.nick.length}/16</small></span>
        <button class="btn primary pe-save" data-a="saveNick" disabled><span>${$t('Сохранить')}</span>${cost ? `<small>${fmt(cost)} ${ICON.sparkN(cost)}</small>` : ''}</button></div>
      <p class="pe-note">${peNickNote()}</p></section>
    <div class="pe-tiles">
      ${tile('pickAvatar', 'avatar', photoOn ? $t('Карта-аватар') : $t('Аватар'), card({ avatar: p.avatar }, 'pe-tl-ava', false), esc(S.CARDS[p.avatar]?.name || '—'), photoOn ? $t('если фото выключено') : '')}
      ${tile('pickFrame', 'frame', $t('Рамка'), p.frame ? card(myAva(), 'pe-tl-ava pe-tl-fr', true) : noFrame, p.frame ? esc(FRAMES[p.frame]?.name || '—') : $t('Без рамки'), frN ? $t('доступно {0}', frN) : '')}
      ${tile('pickTitle', 'title', $t('Титул'), titlePlate(p.title, esc(p.titleName)), '', '', p.titleName.length > 28 ? 'wide long' : 'wide')}
      ${peLookTiles(tile)}
    </div>
    ${peSetHtml()}
    ${tg}`;
}
// Фон профиля и витрина в окне «Профиль» (26.11.2026, хозяин игры: «и после покупки акции чтоб можно было здесь менять фон профиля
// и витрину профиля»): витрины появляются, когда есть что выбрать (набор акции куплен или пришёл подарком). Превью — сама картинка
// (обычные — паспорт и сцена профиля), выбор — окно pickLookSheet
const LOOK_BASE = { bg: '/visuals/profile/passport-2.webp', stage: '/visuals/profile/stage-2.webp' };
const lookImg = (k, kind) => lookOf(k, kind)?.img || LOOK_BASE[kind];
const lookName = (k, kind) => (lookOf(k, kind) ? $t(lookOf(k, kind).name) : $t('Обычный'));
function peLookTiles(tile) {
  const p = S.me.profile, bgs = (p.bgs || []).filter((k) => lookOf(k, 'bg')), sts = (p.stages || []).filter((k) => lookOf(k, 'stage'));
  if (!bgs.length && !sts.length) return '';
  const pv = (k, kind) => `<span class="pe-lk-pv ${kind}" style="background-image:url('${lookImg(k, kind)}')" aria-hidden="true"></span>`;
  return tile('pickBg', 'bg', $t('Фон профиля'), pv(p.bg, 'bg'), esc(lookName(p.bg, 'bg')), $t('доступно {0}', bgs.length + 1))
    + tile('pickStage', 'stage', $t('Витрина'), pv(p.stage, 'stage'), esc(lookName(p.stage, 'stage')), $t('доступно {0}', sts.length + 1));
}
// набор акции у игрока есть, а надето не всё — строка «Надеть всё»: рамка, титул, фон и витрина разом (эмодзи надевать не нужно)
function lookSetOpen() {
  const p = S.me.profile;
  return Object.entries(LOOK_SETS).find(([, l]) => (p.bgs || []).includes(l.bg) && (p.frames || []).includes(l.frame)
    && (p.frame !== l.frame || p.title !== l.title || p.bg !== l.bg || p.stage !== l.stage)) || null;
}
function peSetHtml() {
  const set = lookSetOpen();
  if (!set) return '';
  const [k, l] = set;
  return `<button class="pe-set" data-a="lookAll" data-k="${esc(k)}"><span class="pe-set-pv" style="background-image:url('${PROFILE_BGS[l.bg].img}')" aria-hidden="true"></span>`
    + `<span class="grow"><b>«${esc($t(l.name))}»</b><small>${$t('рамка, титул, фон и витрина разом')}</small></span><em>${$t('Надеть всё')}</em></button>`;
}
// открыть окно (или обновить на месте — заголовок тот же); mark — что поменялось: строка подсвечивается один раз
function openProfEdit(mark = '') {
  S.peBack = false;
  openSheet(profEditHtml());
  const sh = $('#overlay .sheet');
  if (!sh) return;
  sh.classList.add('qt-sh', 'pe-sh');
  if (mark) sh.querySelector(`[data-pe="${mark}"]`)?.classList.add('pe-new');
}
// набор ника: счётчик знаков; «Сохранить» горит, только если ник другой и не короче 3 знаков (пробелы по краям не считаются —
// сервер их срезает, setNick)
function peNickSync() {
  const inp = $('#nickin'), sh = inp?.closest('.pe-sh');
  if (!sh) return;
  const val = inp.value, t = val.trim().replace(/\s+/g, ' ');
  const cnt = $('#pe-cnt');
  if (cnt) cnt.textContent = `${val.length}/16`;
  const save = sh.querySelector('.pe-save');
  if (save) save.disabled = inp.disabled || t === S.me.nick || t.length < 3;
}
document.addEventListener('input', (e) => { if (e.target.id === 'nickin') peNickSync(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.target.id !== 'nickin' || !e.target.closest('.pe-sh')) return;
  e.preventDefault();
  const save = $('#overlay .pe-save');
  if (save && !save.disabled) save.click(); else e.target.blur();
});
// выбор сделан: открыт из окна — обратно в окно, строка с новым значением подсвечивается; иначе окно закрывается, как раньше
function peDone(back, mark) {
  if (back) { render(); sheetSwap(() => openProfEdit(mark)); return; }
  closeSheet(); render();
}
// выбор (аватар, титул, рамка) открыт из окна «Профиль» — помечаем, чтобы вернуться в окно
function peFrom() {
  if (!$('#overlay .pe-sh')) return false;
  S.peBack = true;
  return true;
}


// ---------- поделиться картой ----------
// Рисуем картинку 720×1280 (под сторис): фон верса, карта с рамкой цвета редкости, имя, красота, звёзды, ник.
const loadImg = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });

async function drawOverviewStory(kind, season) {
  const me = S.me;
  const W = 720, H = 1280;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d');
  // фоны — Nano Banana Pro в рисовке театра «vs» (17.11.2026, «давай сгеним в нано банане новые фоны для всех экранов
  // поделиться»): команда — сцена с пятью пьедесталами ровно под карты (positions ниже), сезон — праздник на пирсе
  const [background, logo] = await Promise.all([loadImg(`/visuals/story-${kind}.webp?v=2`), loadImg('/visuals/logo-mark.webp')]);
  try { await Promise.all(['76px "Dela Gothic One"', '800 44px "M PLUS Rounded 1c"', '600 30px "Golos Text"'].map((f) => document.fonts.load(f, $t('UWU Ая')))); } catch {}
  x.fillStyle = '#1f132e';
  x.fillRect(0, 0, W, H);
  if (background) x.drawImage(background, 0, 0, W, H);
  x.textAlign = 'center';
  const text = (value, y, size = 32, color = '#fcf1ff') => {
    x.font = `800 ${size}px "M PLUS Rounded 1c", sans-serif`;
    x.fillStyle = color;
    x.shadowColor = 'rgba(10,6,16,.85)'; x.shadowBlur = 12; // мягкая тёмная тень: надпись читается поверх рисунка фона
    x.fillText(String(value), W / 2, y, W - 130);
    x.shadowBlur = 0;
  };
  if (logo) x.drawImage(logo, (W - 340) / 2, 36, 340, 340 * logo.height / logo.width);
  else text('UWU', 116, 64, '#fae5ff');
  text(kind === 'team' ? $t('Моя команда') : kind === 'profile' ? $t('Мой профиль') : season.final ? $t('Итоги сезона') : $t('Мой сезон'), kind === 'team' ? 260 : kind === 'profile' ? 236 : 300, 48);
  // карта для сторис: арт в кайме цвета редкости, внизу имя и звёзды (команда — пять карт, профиль — витрина из трёх)
  const drawCard = (card, image, left, top, cw, ch) => {
      const own = me.cards[card.id];
      const color = fx.RARITY_COLOR[card.rarity];
      x.save();
      x.beginPath();
      x.roundRect(left, top, cw, ch, 14);
      x.clip();
      x.fillStyle = S.VERSES[card.verse].color;
      x.fillRect(left, top, cw, ch);
      if (image) {
        const scale = Math.max(cw / image.width, ch / image.height);
        x.drawImage(image, left + (cw - image.width * scale) / 2, top + (ch - image.height * scale) / 2, image.width * scale, image.height * scale);
      } else {
        x.fillStyle = '#ffffff70';
        x.font = '800 42px "M PLUS Rounded 1c", sans-serif';
        x.fillText(initials(card.name), left + cw / 2, top + ch * .45);
      }
      const shade = x.createLinearGradient(0, top + ch * .45, 0, top + ch);
      shade.addColorStop(0, '#10091b00');
      shade.addColorStop(1, '#10091bf5');
      x.fillStyle = shade;
      x.fillRect(left, top, cw, ch);
      x.font = '800 19px "M PLUS Rounded 1c", sans-serif';
      x.fillStyle = '#fcf3ff';
      x.fillText(card.name, left + cw / 2, top + ch - 46, cw - 18);
      x.font = '700 16px "M PLUS Rounded 1c", sans-serif';
      // ряд из пяти: красно-чёрные звёзды Преображения слева, золотые — следом
      const st = own?.stars || 1, red = Math.max(0, Math.min(5, st - 5)), gold = Math.min(5, st) - red;
      const rowW = x.measureText('★'.repeat(red + gold)).width, sx0 = left + cw / 2 - rowW / 2;
      x.textAlign = 'left';
      x.fillStyle = '#ff4a5c'; x.fillText('★'.repeat(red), sx0, top + ch - 20);
      x.fillStyle = '#ffd68c'; x.fillText('★'.repeat(gold), sx0 + x.measureText('★'.repeat(red)).width, top + ch - 20);
      x.textAlign = 'center';
      x.restore();
      x.strokeStyle = color;
      x.lineWidth = 3;
      x.beginPath();
      x.roundRect(left, top, cw, ch, 14);
      x.stroke();
  };
  if (kind === 'team') {
    const cards = me.team.ids.map((id) => S.CARDS[id]);
    const images = await Promise.all(cards.map((card) => card.art?.img ? loadImg(card.art.img) : null));
    const positions = [[74, 350], [278, 350], [482, 350], [176, 650], [380, 650]];
    const cw = 164, ch = 246;
    cards.forEach((card, i) => {
      const [left, top] = positions[i];
      drawCard(card, images[i], left, top, cw, ch);
    });
    text(`${$t('Сила команды {0}', fmt(me.power))}`, 1000, 38, '#ffe0a8');
    text($t('Трое на подиуме · двое в запасе'), 1052, 24, '#dac9e2');
  } else if (kind === 'profile') {
    // витрина — на пьедесталах фона (story-profile.webp: золотой по центру — верх 558, боковые — 587; карта стоит, нижний край чуть
    // ниже верха пьедестала); ник, титул и числа — на полу сцены. Перерисовал фон — перемерь места
    const ids = [0, 1, 2].map((i) => me.profile.showcase[i]).map((id) => (id && S.CARDS[id] ? id : null));
    const places = [[70, 360, 166, 249], [262, 286, 196, 294], [485, 360, 166, 249]];
    const images = await Promise.all(ids.map((id) => (id && S.CARDS[id].art?.img ? loadImg(S.CARDS[id].art.img) : null)));
    ids.forEach((id, i) => { if (id) drawCard(S.CARDS[id], images[i], ...places[i]); });
    text(me.nick, 744, 50, '#fff3fb');
    text(me.profile.titleName, 796, 28, '#ffb3dd');
    text(`${$t('Уровень {0}', me.level)} · ${fmt(me.trophies)} ${$t('трофеев')}`, 848, 28, '#ffe0a8');
    text(`♥ ${fmt(me.likes || 0)} · ${$t('сила {0}', fmt(me.power || 0))}`, 898, 26, '#e9d6f5');
  } else {
    // столбец кончается над луной (она на 72–80 % высоты фона), ник и приглашение — внизу, на пирсе
    text(`${$t('Сезон {0}', season.id)}`, 356, 32, '#ffdba1');
    text($t('Лучший остров'), 440, 24, '#d0beda');
    text(season.bestIslandName, 492, 35);
    text($t('Трофеи'), 584, 24, '#d0beda');
    text(fmt(season.final ? season.trophies : me.trophies), 644, 56, '#ffe0a8');
    if (season.final) {
      text($t('Место в сезоне'), 734, 24, '#d0beda');
      text(season.place ? `№ ${season.place}` : $t('Вне топ-100'), 788, 42);
      text($t('Награды сезона получены'), 862, 28, '#decde6');
    } else {
      text($t('Уровень пропуска'), 734, 24, '#d0beda');
      text(`${season.tier} / ${season.tiers}`, 788, 42);
      text(`${$t('{0} {1} пропуска', fmt(season.points), pl(season.points, 'очко', 'очка', 'очков'))}`, 862, 28, '#decde6');
    }
  }
  if (kind !== 'profile') text(me.nick, kind === 'team' ? 1148 : 1172, 28, '#f7d0ff'); // у профиля ник — крупно на полу сцены
  text($t('Собирай свою историю в UWU'), kind === 'season' ? 1222 : 1204, 23, '#eed8f4');
  return cv.toDataURL('image/jpeg', .86);
}

// Картинка карты для сторис и чата (720×1280). 17.11.2026, хозяин игры: рамка-арка «не очень красиво получилось», «ты не
// все экраны взял там же еще есть с круток поделится выпавшей картой и тд». Теперь карта стоит на пьедестале сцены, как
// в «Команде», и рисуется картой: арт в кайме цвета редкости с ореолом. Фон — по поводу (Nano Banana Pro, рисовка театра
// «vs»): «Поделиться картой» — тихая сцена под одним прожектором (story-card.webp), «Мне выпала!» после круток — та же сцена
// во вспышке лучей и конфетти (story-pull.webp), победа над боссом — его владения из заставки (bosses/intro/<id>.webp, без
// пьедестала; у босса без заставки — сцена). Сверху логотип и повод, под пьедесталом — редкость (у босса — ступень), имя,
// верс, звёзды и Красота (у босса — его приём), ник и приглашение. brag — «Мне выпала!»; boss — { step }.
async function drawShareCard(id, { brag = false, boss = null } = {}) {
  const c = S.CARDS[id], v = S.VERSES[c.verse], e = boss ? null : S.me.cards[id];
  const W = 720, H = 1280;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const rc = fx.RARITY_COLOR[c.rarity] || '#ff8fc4';
  try { await Promise.all(['76px "Dela Gothic One"', '800 44px "M PLUS Rounded 1c"', '600 30px "Golos Text"'].map((f) => document.fonts.load(f, $t('UWU Ая')))); } catch {}
  const bossBg = boss && fx.BOSS_INTROS?.has(id) ? `/visuals/bosses/intro/${id}.webp?v=2` : null;
  const [bg, art, logo, beautyIc] = await Promise.all([
    loadImg(bossBg || (brag ? '/visuals/story-pull.webp?v=1' : '/visuals/story-card.webp?v=3')),
    c.art?.img ? loadImg(c.art.img) : null,
    loadImg(lang() === 'en' ? '/visuals/logo-mark.webp' : '/visuals/logo.webp'), // на logo.webp подпись «карточная игра» по-русски
    loadImg('/visuals/stats/beauty.webp'),
  ]);
  x.fillStyle = '#120b18'; x.fillRect(0, 0, W, H);
  if (bg) { const k = Math.max(W / bg.width, H / bg.height); x.drawImage(bg, (W - bg.width * k) / 2, (H - bg.height * k) / 2, bg.width * k, bg.height * k); }
  let g;
  if (bossBg) { // у владений босса нет нарисованной тёмной полосы — затемнение снизу и чуть сверху, под логотип
    g = x.createLinearGradient(0, H * 0.56, 0, H); g.addColorStop(0, 'rgba(12,7,18,0)'); g.addColorStop(0.35, 'rgba(12,7,18,.8)'); g.addColorStop(1, 'rgba(12,7,18,.96)');
    x.fillStyle = g; x.fillRect(0, H * 0.56, W, H * 0.44);
    g = x.createLinearGradient(0, 0, 0, 230); g.addColorStop(0, 'rgba(12,7,18,.7)'); g.addColorStop(1, 'rgba(12,7,18,0)'); x.fillStyle = g; x.fillRect(0, 0, W, 230);
  }
  // карта 380×570 по центру; низ — на верху пьедестала (806 px: так нарисованы фоны сцены)
  const cw = 380, ch = 570, cx0 = (W - cw) / 2, cy0 = 806 - ch;
  g = x.createRadialGradient(W / 2, cy0 + ch / 2, 60, W / 2, cy0 + ch / 2, 400); g.addColorStop(0, rc + '66'); g.addColorStop(1, rc + '00');
  x.fillStyle = g; x.fillRect(0, cy0 - 140, W, ch + 280); // ореол редкости за картой
  x.save();
  x.shadowColor = 'rgba(8,4,14,.75)'; x.shadowBlur = 34; x.shadowOffsetY = 14;
  x.fillStyle = v.color; x.beginPath(); x.roundRect(cx0, cy0, cw, ch, 22); x.fill();
  x.restore();
  x.save(); x.beginPath(); x.roundRect(cx0, cy0, cw, ch, 22); x.clip();
  if (art) {
    const k = Math.max(cw / art.width, ch / art.height);
    x.drawImage(art, cx0 + (cw - art.width * k) / 2, cy0 + (ch - art.height * k) / 2, art.width * k, art.height * k);
  } else {
    g = x.createLinearGradient(0, cy0, 0, cy0 + ch); g.addColorStop(0, v.color); g.addColorStop(1, '#120b18'); x.fillStyle = g; x.fillRect(cx0, cy0, cw, ch);
    x.textAlign = 'center'; x.font = '800 150px "M PLUS Rounded 1c", sans-serif'; x.fillStyle = 'rgba(255,255,255,.24)'; x.fillText(initials(c.name), W / 2, cy0 + ch * 0.55);
  }
  x.restore();
  // кайма: тушь снаружи, цвет редкости, светлая нить внутри; у Mythic — ещё голубая
  const frame = (pad, r, lw, col) => { x.lineWidth = lw; x.strokeStyle = col; x.beginPath(); x.roundRect(cx0 - pad, cy0 - pad, cw + pad * 2, ch + pad * 2, r); x.stroke(); };
  frame(4, 26, 9, '#160b2a');
  frame(0, 22, 7, rc);
  frame(-8, 15, 2, 'rgba(255,255,255,.55)');
  if (c.rarity === 'mythic') frame(-12, 12, 2, '#3fe0ff');
  // логотип и повод
  x.textAlign = 'center';
  if (logo) { x.shadowColor = 'rgba(10,6,16,.8)'; x.shadowBlur = 18; x.drawImage(logo, (W - 300) / 2, 26, 300, 300 * logo.height / logo.width); x.shadowBlur = 0; }
  else { x.font = '64px "Dela Gothic One", sans-serif'; x.fillStyle = '#fcf3ff'; x.fillText('UWU', W / 2, 100); }
  if (brag || boss) { x.font = '900 46px "M PLUS Rounded 1c", sans-serif'; x.fillStyle = '#fcf3ff'; x.shadowColor = rc; x.shadowBlur = 20; x.fillText(boss ? $t('Босс повержен!') : $t('Мне выпала!'), W / 2, 196); x.shadowBlur = 0; }
  const pill = (text, cx, cy, bg2, fg, font) => { x.font = font; const w = x.measureText(text).width + 44; x.fillStyle = bg2; x.beginPath(); x.roundRect(cx - w / 2, cy - 26, w, 52, 26); x.fill(); x.fillStyle = fg; x.fillText(text, cx, cy + 9); };
  // под пьедесталом: редкость (у босса — ступень), имя, верс; дальше звёзды и Красота (у босса — его приём). Под строками —
  // мягкая тёмная тень-овал: на светлом паркете сцены верс и пустые звёзды иначе теряются
  x.save(); x.translate(W / 2, 1010); x.scale(1.7, 1);
  g = x.createRadialGradient(0, 0, 30, 0, 0, 200); g.addColorStop(0, 'rgba(12,7,18,.62)'); g.addColorStop(1, 'rgba(12,7,18,0)');
  x.fillStyle = g; x.fillRect(-W / 2 / 1.7 - 10, -200, W / 1.7 + 20, 400); x.restore();
  pill(boss ? `${$t('Испытание {0}', STEP_R[(boss.step || 1) - 1])}` : S.roster.rarity[c.rarity].label, W / 2, 880, rc, '#150b1e', '800 26px "M PLUS Rounded 1c", sans-serif');
  x.font = '900 66px "M PLUS Rounded 1c", sans-serif'; x.fillStyle = '#fff'; x.shadowColor = rc; x.shadowBlur = 22; x.fillText(c.name, W / 2, 972, W - 110); x.shadowBlur = 0;
  x.shadowColor = 'rgba(10,6,16,.85)'; x.shadowBlur = 10;
  x.font = '600 28px "Golos Text", sans-serif'; x.fillStyle = '#e6d6ec'; x.fillText(v.name, W / 2, 1012, W - 120);
  x.shadowBlur = 0;
  const stars = e?.unlocked ? e.stars : 0, redN = Math.max(0, Math.min(5, stars - 5));
  // red — звезда Преображения: градиент от красного к чёрному и светлая кайма, как у значка в игре
  const star = (sx, sy, r, on, red) => {
    x.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; x[i ? 'lineTo' : 'moveTo'](sx + rr * Math.cos(a), sy + rr * Math.sin(a)); }
    x.closePath();
    if (red) {
      const gr = x.createLinearGradient(sx, sy - r, sx, sy + r);
      gr.addColorStop(0, '#ff4a5c'); gr.addColorStop(0.45, '#b0001e'); gr.addColorStop(1, '#160006');
      x.lineJoin = 'round'; x.lineWidth = 5; x.strokeStyle = '#ff9aa5'; x.stroke();
      x.fillStyle = gr; x.fill();
    } else { x.fillStyle = on ? '#ffd27a' : 'rgba(255,255,255,.18)'; x.fill(); }
    if (on) { x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.moveTo(sx, sy - r); x.lineTo(sx - r * 0.3, sy - r * 0.1); x.lineTo(sx, sy); x.closePath(); x.fill(); }
  };
  if (boss) {
    const mv = S.trials?.queen?.id === id ? S.trials.queen.move?.name : null;
    if (mv) pill(`${$t('Приём «{0}» не помог', mv)}`, W / 2, 1076, 'rgba(255,255,255,.12)', '#fcf3ff', '700 26px "M PLUS Rounded 1c", sans-serif');
  } else {
    for (let i = 0; i < 5; i++) star(W / 2 + (i - 2) * 48, 1056, 20, i < stars, i < redN);
    const beautyVal = e?.unlocked ? e.stats.beauty : c.base.beauty;
    const bt = `${$t('Красота {0}', beautyVal)}`;
    pill(bt, W / 2 + (beautyIc ? 20 : 0), 1112, 'rgba(255,255,255,.12)', '#fcf3ff', '700 26px "M PLUS Rounded 1c", sans-serif');
    if (beautyIc) { x.font = '700 26px "M PLUS Rounded 1c", sans-serif'; const bw = x.measureText(bt).width + 44; x.drawImage(beautyIc, W / 2 + 20 - bw / 2 - 36, 1112 - 24, 34, 34 * beautyIc.height / beautyIc.width); }
  }
  // игрок и приглашение — кристальной кнопкой, как в игре
  x.font = '700 28px "M PLUS Rounded 1c", sans-serif'; x.fillStyle = '#f7d0ff'; x.shadowColor = 'rgba(10,6,16,.85)'; x.shadowBlur = 10; x.fillText(`${$t('Игрок {0}', S.me.nick)}`, W / 2, 1164, W - 120); x.shadowBlur = 0;
  g = x.createLinearGradient(0, H - 96, 0, H - 38); g.addColorStop(0, '#fff0fb'); g.addColorStop(.45, '#f4b8ff'); g.addColorStop(1, '#c98bff');
  x.shadowColor = 'rgba(255,156,232,.7)'; x.shadowBlur = 22;
  x.fillStyle = g; x.beginPath(); x.roundRect(110, H - 96, W - 220, 58, 29); x.fill(); x.shadowBlur = 0;
  x.lineWidth = 2; x.strokeStyle = '#6a2fa8'; x.stroke();
  x.font = '800 26px "M PLUS Rounded 1c", sans-serif'; x.fillStyle = '#2a0c4c'; x.fillText($t('Заходи по ссылке — 10 круток сразу'), W / 2, H - 58, W - 260);
  return cv.toDataURL('image/jpeg', 0.86);
}
async function showStoryImage(jpg, { title, text, filename }) {
  if (!IN_TG) {
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${esc(title)}</h2>
      <img class="share-preview" src="${jpg}" alt="">
      <a class="btn primary block" style="margin-top:12px" href="${jpg}" download="${esc(filename)}">${$t('Сохранить картинку')}</a>`);
    return;
  }
  const result = await api('share/card', { jpg });
  const url = location.origin + result.url;
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${esc(title)}</h2>
    <img class="share-preview" src="${esc(result.url)}" alt="">
    <div class="btns" style="margin-top:12px"><button class="btn primary" data-a="shareStory" data-url="${esc(url)}" data-text="${esc(text)}">${$t('В сторис')}</button><button class="btn" data-a="shareChat" data-url="${esc(url)}" data-text="${esc(text)}">${$t('В чат')}</button></div>`);
}

// boss — победа над боссом Испытаний: { step }
async function shareCard(id, button, brag = false, boss = null) {
  const card = S.CARDS[id];
  button?.setAttribute('aria-busy', 'true');
  try {
    const jpg = await drawShareCard(id, { brag, boss });
    const text = boss ? `${$t('Победа над {0} в Испытаниях UWU! Залетай — по ссылке 10 круток сразу', card.name)}`
      : brag ? `${$t('Мне выпала {0} ({1}) в UWU! Залетай — по ссылке 10 круток сразу', card.name, S.roster.rarity[card.rarity].label)}`
      : `${$t('Моя {0} ({1}) в UWU! Залетай — по ссылке 10 круток сразу', card.name, S.roster.rarity[card.rarity].label)}`;
    await showStoryImage(jpg, { title: boss ? $t('Победа над боссом') : brag ? $t('Похвастаться') : $t('Поделиться картой'), text, filename: `uwu-${id}.jpg` });
  } finally {
    button?.removeAttribute('aria-busy');
  }
}

async function shareOverview(kind, button, report = null) {
  if (kind !== 'team' && kind !== 'season' && kind !== 'profile') return;
  button?.setAttribute('aria-busy', 'true');
  try {
    let season = null;
    if (kind === 'season') {
      season = report ? {
        final: true, id: report.season, trophies: report.trophiesBefore,
        bestIslandName: S.roster.islands[report.bestIsland]?.name || '',
        place: report.place,
      } : await api('season');
    }
    const jpg = await drawOverviewStory(kind, season);
    const title = kind === 'team' ? $t('Поделиться командой') : kind === 'profile' ? $t('Поделиться профилем') : $t('Поделиться сезоном');
    const text = kind === 'team' ? `${$t('Моя команда в UWU — сила {0}. Собери свою!', fmt(S.me.power))}`
      : kind === 'profile' ? `${$t('Мой профиль в UWU — {0} трофеев. Собери свою витрину!', fmt(S.me.trophies))}`
      : `${$t('Мой сезон {0} в UWU — {1} трофеев. Присоединяйся!', season.id, fmt(season.final ? season.trophies : S.me.trophies))}`;
    await showStoryImage(jpg, { title, text, filename: `uwu-${kind}.jpg` });
  } finally {
    button?.removeAttribute('aria-busy');
  }
}

// Прогресс по версам: сколько тянок открыто, у собранных — титул «Знаток».
function verseProgress() {
  return S.roster.verses.map((v) => {
    const cards = S.roster.cards.filter((c) => c.verse === v.id && !c.special);
    const have = cards.filter((c) => S.me.cards[c.id]?.unlocked).length;
    return { v, have, total: cards.length, done: have === cards.length };
  }).filter((x) => x.total > 0); // «Особые» — без обычных карт, это не коллекция
}
function versePanel() {
  const list = verseProgress();
  const done = list.filter((x) => x.done).length;
  return `<div class="panel">
    <h3>${$t('Коллекции версов')} <small>${$t('собрано {0} из {1}', done, list.length)}</small></h3>
    <div class="hs-wrap pv-hs"><div class="vb-grid pv-vr">${list.map(({ v, have, total, done: full }, k) => `<div class="vb ${full ? 'done' : ''}" style="--vc:${v.color};--p:${(have / (total || 1)).toFixed(3)};--k:${k}" data-a="verseGo" data-v="${v.id}">
      <span class="vb-ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="trk" cx="22" cy="22" r="19"/><circle class="val" cx="22" cy="22" r="19"/></svg><i>${VICON(v.id)}</i>${full ? $t('<img class="vb-medal" src="/visuals/icons/medal.webp?v=2" alt="Знаток">') : ''}</span>
      <b>${esc(v.short || v.name)}</b><small>${have}/${total}</small></div>`).join('')}</div>${HS_ARROWS}</div>
  </div>`;
}

// ---------- настройки ----------
// Вибрация и эффекты хранит телефон, напоминания от бота — сервер. Язык (public/i18n.js): выбор пишется в телефон, игра
// перезапускается — словарь грузится до первой отрисовки.
// Окно — с 18.11.2026 (хозяин игры: «в настройках сделай новые значки для того чего не делали в нано банане про и сделай красивый
// дизайн»): шапка с проводницей прежняя; язык — сверху, сегментами; дальше группы «Звук и отклик», «Экран», «Игра», «Уведомления»,
// «Помощь» — панель на группу, строки через тонкую черту. Строка с переключателем — одна кнопка во всю ширину (касание ≥ 58 px), сам
// переключатель — рисунок. Описания — короткие и только там, где без них непонятно. Значки — набор visuals/icons (Nano Banana Pro,
// лист «l» в tools/prompts/arena-lobby.md): globe, vibro, music, sound, feather, eye-off, bell, lifebuoy; свиток «Обучения» — прежний
// из набора, у подсказок — лицо проводницы. Переключение перерисовывает окно на месте (openSheet: тот же заголовок, без въезда).
function openSettings() {
  const st = S.me.settings || { notify: true };
  // v — версия картинки (?v=1 браузер держит в кэше долго): перерисовал — поднять у этого значка
  const ic = (n, v = 1) => `<i class="set-ic"><img src="/visuals/icons/${n}.webp?v=${v}" alt="" width="160" height="160" decoding="async"></i>`;
  const face = '<i class="set-ic face"><img src="/visuals/mascot-happy.webp?v=2" alt="" width="96" height="96" decoding="async"></i>';
  const note = (t) => (t ? `<small>${t}</small>` : '');
  const tog = (icon, title, sub, on, action) => `<button type="button" class="set-row" role="switch" aria-checked="${on}" data-a="${action}">${icon}<span class="grow"><b>${title}</b>${note(sub)}</span><span class="sw${on ? ' on' : ''}" aria-hidden="true"><i></i></span></button>`;
  const act = (icon, title, sub, btn) => `<div class="set-row">${icon}<span class="grow"><b>${title}</b>${note(sub)}</span>${btn}</div>`;
  let k = 0;
  const grp = (title, rows) => `<section class="set-grp" style="--k:${k++}">${title ? `<h3>${title}</h3>` : ''}<div class="set-box">${rows}</div></section>`;
  const blocked = st.blocked && st.notify;
  // i18n:off — названия языков всегда на своём языке
  const langTitle = lang() === 'en' ? 'Language · Язык' : 'Язык · Language';
  const langs = [['ru', 'Русский'], ['en', 'English']].map(([l, n]) => `<button type="button" class="${lang() === l ? 'on' : ''}" aria-pressed="${lang() === l}" data-a="setLang" data-l="${l}" lang="${l}">${n}</button>`).join('');
  // i18n:on
  openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
    <div class="set-hero"><img src="/visuals/mascot-happy.webp?v=2" alt="" width="512" height="468" data-a="perfTap"><div><h2>${$t('Настройки')}</h2><p>${$t('Настрой игру под себя')}</p></div></div>
    <div class="set-list">
      ${grp('', `<div class="set-row">${ic('globe')}<span class="grow"><b>${langTitle}</b></span></div><div class="set-seg">${langs}</div>`)}
      ${grp($t('Звук и отклик'), tog(ic('music', 4), $t('Музыка'), '', snd.musicOn, 'setMusic') + tog(ic('sound'), $t('Звуки'), '', snd.soundOn, 'setSound') + tog(ic('vibro'), $t('Вибрация'), '', fx.vibro, 'setVibro'))}
      ${grp($t('Экран'), tog(ic('feather'), $t('Лёгкие эффекты'), $t('Если телефон греется или тормозит'), fx.lite, 'setLite')
        + tog(ic('eye-off'), $t('Отключить 18+ арты'), $t('Только первый арт — на всех картах'), firstArt(), 'setFirstArt'))}
      ${grp($t('Игра'), tog(face, $t('Подсказки проводницы'), $t('Советы по ходу игры, каждый — один раз'), tut.hintsOn(), 'setHints')
        + act(ic('scroll'), $t('Обучение заново'), $t('Подарки второй раз не выдаются'), `<button type="button" class="btn set-go" data-a="tutRestart">${$t('Начать')}</button>`))}
      ${grp($t('Уведомления'), tog(ic('bell'), $t('Напоминания от бота'), $t('Не чаще раза в день, с 12 до 21 по Москве'), !!st.notify, 'setNotify')
        // чат гильдии (19.11.2026): упомянули, позвали на бой, подарили осколок — бот пишет, пока игрока нет в игре
        + (S.me.guild ? tog(ic('chat'), $t('Чат гильдии в Telegram'), $t('Упоминания, вызовы, подарки осколков и битва гильдий — пока тебя нет в игре'), st.gnotify !== false, 'setGNotify') : '')
        + (blocked ? $t('<div class="set-warn"><b>Бот заблокирован в Telegram</b><span>Напоминания не дойдут. Открой чат с ботом и нажми «Разблокировать» внизу.</span></div>') : ''))}
      ${S.roster?.support ? grp($t('Помощь'), act(ic('lifebuoy'), $t('Поддержка'), $t('Нашёл ошибку — напиши, ответим в Telegram'), `<button type="button" class="btn set-btn" data-a="support">${$t('Написать')}</button>`)) : ''}
    </div>`);
}

// ---------- почта (17.11.2026, хозяин игры: «давай создадим почту куда игрокам будут приходить награды с сообщениями от
// разрабов через админку») ----------
// Конверт в верхней полосе (между искрами и шестерёнкой) со счётчиком писем, которые ждут: не прочитаны или с незабранной
// наградой (me.mail.n). Окно «Почта» — список (новые ярче, с наградой — фишки), письмо — от кого, когда, текст как его написал
// админ (поле raw — без перевода), награда и золотая «Забрать»; несколько наград — «Забрать всё». Тянки на выбор — обычными
// наградами «на выбор» (после «Забрать» сразу открывается выбор). Новое письмо — плашкой один раз (localStorage uwuMailTop:<id>).
// свой значок почты — почтовый ящик (конверт с сердцем — «Подарки от друзей», с ним не путать)
const MAIL_IC = '<img class="mail-ic" src="/visuals/icons/mail.webp?v=2" alt="" width="160" height="160" decoding="async">';
// письмо-подарок соклановца (19.11.2026, магазин гильдии) — коробка с бантом вместо ящика, тем же размером
const GIFT_MAIL_IC = '<img class="mail-ic" src="/visuals/icons/gift.webp?v=2" alt="" width="160" height="160" decoding="async">';
const mailBadgeHtml = (m) => (m?.mail?.n ? `<b class="mail-n">${m.mail.n > 9 ? '9+' : m.mail.n}</b>` : '');
function mailRewardPills(r) {
  if (!r) return [];
  const out = [];
  if (r.iskry) out.push(`${RWS(r.iskry)}${fmt(r.iskry)}`);
  if (r.ticketsVerse) out.push(`${RW('ticket-verse')}×${r.ticketsVerse}`);
  if (r.ticketsStd) out.push(`${RW('ticket-std')}×${r.ticketsStd}`);
  if (r.essence) out.push(`${ICON.essence}${fmt(r.essence)}`);
  if (r.pick) out.push(`${IC(r.pick.rarity === 'mythic' ? 'mythic-heart' : r.pick.rarity === 'legendary' ? 'chest-legendary' : 'chest-epic')}${$t('{0} на выбор', S.roster.rarity[r.pick.rarity]?.label || '')}${r.pick.n > 1 ? ` ×${r.pick.n}` : ''}`);
  // вещь — подарок соклановца из магазина гильдии (19.11.2026)
  if (r.item) out.push(`${itm.icon(r.item.kind, r.item.q)}${itm.label(r.item.kind, r.item.q)}`);
  // подарок за звёзды (20.11.2026): автобой стартового набора, дни «Блеска», премиум-пропуск
  out.push(...sg.pills(r));
  return out;
}
const mailDate = (at) => new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
// письмо: от кого и когда, заголовок, текст, награда (preview — в админке, без кнопки)
// Подарок за звёзды (20.11.2026, star-gift.js giftHero): сверху — коробка с бантом, из-за неё выглядывает товар; только что
// забрали (S.mailJust) — коробка открывается. Он не сгорает — «забрать до» не пишем; забрать пока нельзя (m.wait: премиум-
// пропуск, когда премиум этого сезона уже есть) — причина вместо кнопки.
function mailLetterCard(m, preview = false) {
  if (m.invite) return mailInviteCard(m);
  const pills = mailRewardPills(m.reward);
  const paid = !!m.reward?.pack;
  return `<div class="ml-letter${paid ? ' ml-paid' : ''}">
    <div class="ml-from">${m.reward?.gift ? GIFT_MAIL_IC : MAIL_IC}<span><b>${esc(m.raw.from)}</b><small>${mailDate(m.at)}</small></span></div>
    ${paid ? sg.giftHero(m, S.mailJust === m.id) : ''}
    <h2 class="ml-title">${esc(m.raw.title)}</h2>
    <div class="ml-body">${esc(m.raw.body).replace(/\n/g, '<br>')}</div>
    ${pills.length ? `<div class="ml-reward"><div class="ml-pills big">${pills.map((p) => `<span>${p}</span>`).join('')}</div>
      ${m.claimed ? `<div class="ml-got">${CHECK_SVG}<span>${$t('получено')}</span></div>`
        : preview ? '' : m.wait ? `<p class="ml-wait">${IC('clock')}<span>${esc(m.wait)}</span></p>`
        : `<button class="btn gold block ml-take" data-a="mailClaim" data-id="${m.id}">${paid ? $t('Открыть подарок') : $t('Забрать')}</button>`}
      ${m.claimed || paid ? '' : `<small class="ml-until">${$t('забрать до {0}', mailDate(m.expiresAt))}</small>`}</div>` : ''}
  </div>`;
}
// ---------- приглашение в гильдию письмом (22.11.2026, хозяин игры: «над сделать чтоб можно было приглашать главам и замам
// гильдий по почте игроков разных потому что же щас только через общий чат можно связться а многие его не чекают») ----------
// Сервер — server/game/guild-invite.js: у письма поле invite = { guild, by, state, why? }. Имя и описание гильдии — только из
// invite.guild.raw, ник позвавшего — из raw.from (by.nick английскому игроку может перевестись). В списке — значок гильдии
// вместо ящика и состояние фишкой; в письме — от кого и кто он в гильдии, карточка гильдии (guild.js invCard) и кнопки по
// состоянию: open — «Вступить», «Посмотреть гильдию» (карточка гильдии с «Вступить» по письму — gd.cardFor) и тихое
// «Отказаться» (вторым нажатием); joined — «Ты в гильдии» и «К гильдии»; no / gone — строкой; closed — почему и «Посмотреть
// гильдию». Вступил — почта закрывается, вкладка «Гильдия» со страницей из ответа и праздник (как после guild/join).
const DOOR_MAIL_IC = '<img class="mail-ic" src="/visuals/icons/door-open.webp?v=2" alt="" width="160" height="160" decoding="async">';
const invState = (s) => ({ open: $t('ждёт ответа'), joined: $t('ты вступил'), no: $t('отказ'), gone: $t('гильдии нет'), closed: $t('вступить нельзя') }[s] || '');
const invFrom = (m) => (m.invite?.by?.role === 'deputy' ? $t('от заместителя {0}', esc(m.raw.from)) : $t('от главы {0}', esc(m.raw.from)));
function mailInviteCard(m) {
  const v = m.invite, g = v.guild || {}, st = v.state, gid = g.id;
  const role = v.by?.role === 'deputy' ? $t('заместитель главы') : $t('глава гильдии');
  const until = mailDate(m.expiresAt);
  // по письму вступают сразу, даже в гильдию по заявке, закрытую или с порогом выше твоих трофеев — так и пишем
  const easy = g.entry && (g.entry !== 'open' || (S.me?.trophies || 0) < (g.minTrophies || 0));
  const mine = S.me?.guild?.id === gid;
  const acts = {
    open: `<button class="btn primary block ml-gi-join" data-a="mailInvJoin" data-id="${m.id}">${$t('Вступить')}</button>
      <button class="btn block ml-gi-view" data-a="mailInvGuild" data-id="${m.id}">${$t('Посмотреть гильдию')}</button>
      <button class="ml-gi-no" data-a="mailInvNo" data-id="${m.id}">${$t('Отказаться')}</button>
      <small class="ml-until">${easy ? $t('по письму — сразу, без заявки · ждёт до {0}', until) : $t('ждёт ответа до {0}', until)}</small>`,
    joined: mine ? `<p class="ml-gi-done ok">${CHECK_SVG}<span>${$t('Ты в гильдии')}</span></p><button class="btn primary block ml-gi-join" data-a="tab" data-t="guild">${$t('К гильдии')}</button>`
      : `<p class="ml-gi-done ok">${CHECK_SVG}<span>${$t('Ты вступал по этому приглашению')}</span></p>`,
    no: `<p class="ml-gi-done">${$t('Ты отказался')}</p>`,
    gone: `<p class="ml-gi-done">${$t('Гильдии больше нет')}</p>`,
    closed: `<p class="ml-gi-stop">${IC('lock')}<span>${esc(v.why || $t('Сейчас не вступить'))}</span></p>
      <button class="btn block ml-gi-view" data-a="mailInvGuild" data-id="${m.id}">${$t('Посмотреть гильдию')}</button>`,
  }[st] || '';
  return `<div class="ml-letter ml-ginv ${esc(st || '')}">
    <div class="ml-from">${DOOR_MAIL_IC}<span><b>${esc(m.raw.from)}</b><small>${role} · ${mailDate(m.at)}</small></span></div>
    <h2 class="ml-title">${esc(m.raw.title)}</h2>
    ${gd.invCard(v)}
    <div class="ml-gi-acts">${acts}</div>
  </div>`;
}
function mailListHtml(list) {
  const can = list.filter((m) => m.reward && !m.claimed).length;
  return `<button class="x ml-x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${$t('Почта')}</h2>
    ${can > 1 ? `<button class="btn gold block ml-all" data-a="mailClaimAll">${$t('Забрать всё · {0}', can)}</button>` : ''}
    ${list.length ? `<div class="ml-list">${list.map((m, k) => `<button class="ml-row${m.read ? '' : ' new'}${m.invite ? ' ml-ginv' : ''}" data-a="mailLetter" data-id="${m.id}" style="--k:${Math.min(k, 12)}">
      <span class="ml-ic">${m.invite ? gd.invEmblem(m.invite) : m.reward?.gift ? GIFT_MAIL_IC : MAIL_IC}</span>
      <span class="grow"><b>${esc(m.raw.title)}</b><small>${m.invite ? invFrom(m) : esc(m.raw.body.split('\n')[0])}</small>
        ${m.invite ? `<span class="ml-pills"><i class="ml-gst ${esc(m.invite.state)}">${invState(m.invite.state)}</i></span>` : ''}
        ${m.reward ? `<span class="ml-pills">${mailRewardPills(m.reward).map((p) => `<i>${p}</i>`).join('')}${m.claimed ? `<em>${$t('получено')}</em>` : ''}</span>` : ''}</span>
      <span class="ml-date">${mailDate(m.at)}</span></button>`).join('')}</div>`
      : `<div class="ml-empty"><img src="/visuals/mascot-empty-still.webp?v=1" alt="" width="512" height="468"><b>${$t('Писем пока нет')}</b><p>${$t('Сюда приходят письма от команды игры: новости и подарки')}</p></div>`}`;
}
const mailLetterHtml = (m) => `<button class="x ml-x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button>
  <button class="ml-back" data-a="mailOpen">‹ ${$t('Почта')}</button>${mailLetterCard(m)}`;
// счётчик на конверте после прочтения или «Забрать» — по списку на руках, без перерисовки страницы
function mailRecount() {
  if (!S.me?.mail || !S.mail) return;
  const n = S.mail.filter((x) => !x.read || (x.reward && !x.claimed)).length;
  S.me.mail = { ...S.me.mail, n, unread: S.mail.filter((x) => !x.read).length, rewards: S.mail.filter((x) => x.reward && !x.claimed).length };
  const b = $('.top .mail-b');
  if (b) b.innerHTML = MAIL_IC + mailBadgeHtml(S.me);
}
// сводка почты из опроса duel/inbox (20.11.2026): изменилась — счётчик на ящике и плашка нового письма, без перерисовки
// Плашка — и для письма, которое пришло до входа в игру: профиль при запуске checkMail не зовёт, а первый опрос идёт через
// полторы секунды; checkMail сама помнит, какое письмо уже показывала
function mailSync(mail) {
  if (!S.me || !mail) return;
  const was = S.me.mail;
  S.me.mail = mail;
  if (!was || was.n !== mail.n || was.top?.id !== mail.top?.id) {
    S.mail = null; // список писем на руках устарел — окно «Почта» загрузит его заново
    const b = $('.top .mail-b');
    if (b) b.innerHTML = MAIL_IC + mailBadgeHtml(S.me);
  }
  checkMail();
}
// новое письмо — плашкой один раз; в бою и в обучении — нет (счётчик на конверте останется)
function checkMail() {
  const t = S.me?.mail?.top;
  if (!t || S.battle || (S.me.tutorial && !S.me.tutorial.done)) return;
  const key = `uwuMailTop:${S.me.id}`;
  let seen = 0;
  try { seen = Number(localStorage.getItem(key)) || 0; } catch {}
  if (t.id <= seen) return;
  try { localStorage.setItem(key, String(t.id)); } catch {}
  // подарок за звёзды или от соклановца (20.11.2026) — «Тебе подарок!», нажатие по плашке открывает почту
  if (t.gift) { rewardToast(t.gift.from ? $t('от {0} — открой почту', t.gift.from) : $t('Открой почту'), $t('Тебе подарок!'), 'gift', 'mailOpen'); return; }
  // приглашение в гильдию (22.11.2026): имя гильдии — из заголовка письма (оно в конце, в кавычках «…» или “…”)
  if (t.invite) {
    const name = /[«“]([^«»“”]+)[»”]\s*$/.exec(t.raw || '')?.[1];
    rewardToast(name ? $t('«{0}» — открой почту', name) : $t('Открой почту'), $t('Тебя зовут в гильдию'), 'door-open', 'mailOpen');
    return;
  }
  rewardToast(`«${t.raw}»`, $t('Новое письмо'), 'mail', 'mailOpen');
}

// ---------- админка в игре (09.11.2026) ----------
// i18n:off — админка только на русском (админы — свои)
// Окно для админов (me.admin): найти игрока по нику в игре, @нику в Telegram или id и выдать ему ресурс.
// Права проверяет сервер (game/admin-panel.js); список ресурсов и пределы за раз — тоже с сервера (admin/kinds).
// Выдача — в два нажатия (второе подтверждает). Каждая попадает в журнал внизу окна, его видят все админы.
const ADM_RAR = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const admState = () => S.adm || (S.adm = { tab: 'give', q: '', found: null, target: null, kind: 'iskry', minus: false, n: '', cq: '', card: null,
  rarity: 'legendary', frame: null, title: null, item: null, itemQ: 1, kinds: null, log: [], sure: false, errors: null });
// значения полей — в состояние перед перерисовкой окна (она пересоздаёт поля)
function admSync(reset = true) {
  const A = admState();
  for (const [sel, k] of [['#admq', 'q'], ['#admn', 'n'], ['#admc', 'cq'], ['#admb', 'bq']]) { const el = $(sel); if (el) A[k] = el.value; }
  if (reset) { A.sure = false; A.refund = null; A.betaSure = ''; }
  return A;
}
const admTime = (at) => new Date(at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// Уровень своей тянки — строка в её карточке у админов (06.12.2026, хозяин игры: «9б — только админам»; сервер — admin/level,
// adminSetLevel в game/admin-panel.js): число 1–100, звёзды встают сами, с 51-го — Преображение, правка — в журнал админки.
const ADM_LV_TOP = 100;
const ADM_LV_BAD = `Уровень — целое число от 1 до ${ADM_LV_TOP}`;
function admLevelHtml(id, e) {
  return `<div class="adm-lvl"><b>Уровень · админ</b>
    <div class="reflink adm-row"><input class="field" id="admlv" inputmode="numeric" enterkeyhint="done" maxlength="3" value="${e.level}" autocomplete="off" aria-label="Уровень"><button class="btn" data-a="admLevel" data-id="${id}">Поставить</button></div>
    <small>1–${ADM_LV_TOP}: звёзды встанут сами, с 51-го — Преображение. Правка уходит в журнал админки.</small></div>`;
}
async function openAdmin(load = false) {
  const A = admState();
  if (load || !A.kinds) {
    try { const d = await api('admin/kinds'); A.kinds = d.kinds; A.log = d.log; } catch { return; }
  }
  const K = A.kinds.find((k) => k.id === A.kind) || A.kinds[0];
  const t = A.target;
  const minus = !!(K.minus && A.minus);
  const pRow = (p, on) => `<div class="adm-p${on ? ' on' : ''}"${on ? '' : ` data-a="admPick" data-id="${p.id}"`}><span class="adm-ava">${playerAva(p)}</span><div class="grow"><b>${esc(p.nick || '—')}</b><small>${p.username ? `@${esc(p.username)} · ` : ''}id ${p.id} · ${esc(p.island)}</small></div>${on ? `<button class="adm-x" data-a="admUnpick" aria-label="Другой игрок">${ICON.close}</button>` : ''}</div>`;
  const chips = (items, act, cur) => `<div class="tabs adm-chips">${items.map(([v, label, off]) => `<button class="${v === cur ? 'on' : ''}" data-a="${act}" data-v="${esc(v)}"${off ? ' disabled' : ''}>${label}</button>`).join('')}</div>`;
  let param = '';
  if (t) {
    if (K.card) {
      const q = A.cq.trim().toLowerCase();
      const list = q ? S.roster.cards.filter((c) => c.name.toLowerCase().includes(q) || c.id === q).slice(0, 12) : [];
      param += `<div class="reflink adm-row"><input class="field" id="admc" placeholder="Имя тянки или id" value="${esc(A.cq)}" autocomplete="off"><button class="btn" data-a="admCardFind">Найти</button></div>`
        + (list.length ? chips(list.map((c) => [c.id, `${esc(c.name)} <small>${esc(S.VERSES[c.verse]?.short || S.VERSES[c.verse]?.name || '')} · ${S.roster.rarity[c.rarity].label}</small>`]), 'admCard', A.card)
          : q ? '<div class="small muted adm-sel">Не нашли такую тянку</div>' : '')
        + (A.card && S.CARDS[A.card] ? `<div class="adm-sel">Выбрана: <b>${esc(S.CARDS[A.card].name)}</b> · ${S.roster.rarity[S.CARDS[A.card].rarity].label}</div>` : '');
    }
    if (K.rarity) param += chips(ADM_RAR.map((r) => [r, `<span style="color:var(--r-${r})">${S.roster.rarity[r].label}</span>`]), 'admRar', A.rarity);
    if (K.frame) param += chips(Object.entries(FRAMES).map(([id, f]) => [id, esc(f.name), t.frames.includes(id)]), 'admFrame', A.frame);
    if (K.title) param += chips(Object.entries(S.roster.titles || {}).map(([id, name]) => [id, esc(name), t.titles.includes(id)]), 'admTitle', A.title);
    // вещь для тянки: вид и качество (roster.items)
    if (K.item && S.roster.items) {
      param += chips(Object.entries(S.roster.items.kinds).map(([id, x]) => [id, esc(x.name)]), 'admItem', A.item)
        + chips(S.roster.items.pct.map((p, i) => [String(i + 1), `+${Math.round(p * 100)}%`]), 'admItemQ', String(A.itemQ));
    }
    if (K.max) param += `<div class="adm-n"><input class="field" id="admn" inputmode="numeric" placeholder="${K.unit ? `Сколько ${K.unit}` : 'Сколько'}" value="${esc(A.n)}" autocomplete="off"><small>до ${fmt(K.max)} за раз${K.minus ? ' · снять можно не больше, чем есть' : ''}</small></div>`;
  }
  const verb = K.verb || (minus ? 'Снять' : 'Выдать');
  const head = `<button class="x" data-a="closeSheet" aria-label="Закрыть">${ICON.close}</button>
    <h2>Админка</h2>${chips([['give', 'Выдача'], ['stats', 'Игроки'], ['pay', 'Оплаты'], ['errors', 'Ошибки у игроков'], ['beta', 'Тест'], ['mail', 'Почта']], 'admTab', A.tab)}`;
  if (A.tab === 'errors') return openSheet(head + admErrorsHtml(A.errors));
  if (A.tab === 'pay') return openSheet(head + admPayHtml(A.pay));
  if (A.tab === 'stats') return openSheet(head + admStatsHtml(A.stats));
  if (A.tab === 'beta') return openSheet(head + admBetaHtml(A));
  if (A.tab === 'mail') return openSheet(head + admMailHtml(A));
  openSheet(`${head}
    <p class="small muted adm-sub">Найди игрока и выдай ему ресурс. Всё попадает в журнал внизу.</p>
    <div class="reflink adm-row"><input class="field" id="admq" placeholder="Ник, @ник в Telegram или id" value="${esc(A.q)}" autocomplete="off"><button class="btn primary" data-a="admFind">Найти</button></div>
    ${A.found && !t ? (A.found.length ? `<div class="adm-list">${A.found.map((p) => pRow(p)).join('')}</div>` : '<div class="small muted adm-sel">Никого не нашли</div>') : ''}
    ${t ? `<div class="adm-card">${pRow(t, true)}
        <div class="adm-bal"><span title="Искры">${RW('iskra')}${fmt(t.iskry)}</span><span title="Крутки баннера">${RW('ticket-verse')}${fmt(t.tickets.verse)}</span><span title="Крутки стандартного">${RW('ticket-std')}${fmt(t.tickets.std)}</span><span title="Эссенция"><i class="adm-ess">${ICON.essence}</i>${fmt(t.essence)}</span></div>
        <small class="adm-meta">ур. ${t.level} · ${fmt(t.trophies)} ${pl(t.trophies, 'кубок', 'кубка', 'кубков')} · ${t.cards} ${pl(t.cards, 'тянка', 'тянки', 'тянок')}${t.items ? ` · вещей ${t.items}` : ''}${t.premium ? ' · премиум' : ''}${t.sub ? ' · Блеск' : ''}${t.auto ? ' · автобой' : ''}</small></div>
      <h3 class="adm-h">Что выдать</h3>
      ${chips(A.kinds.map((k) => [k.id, esc(k.label), (k.id === 'premium' && t.premium) || (k.id === 'auto' && t.auto)]), 'admKind', K.id)}
      ${K.minus ? chips([['+', 'Выдать'], ['-', 'Снять']], 'admSign', minus ? '-' : '+') : ''}
      ${param}
      <button class="btn primary block adm-go${A.sure ? ' sure' : ''}" data-a="admGive">${A.sure ? `Точно ${verb.toLowerCase()}? Нажми ещё раз` : verb}</button>
      ${t.purchases?.length ? `<div class="adm-buys"><button class="adm-fold${A.buysOpen ? ' on' : ''}" data-a="admBuys"><b>Покупки · ${t.purchases.length}</b><small>${A.buysOpen ? 'скрыть' : 'показать'}</small></button>${A.buysOpen ? t.purchases.map((x) => `<div class="adm-buy${x.refunded ? ' off' : ''}"><div class="grow"><b>${esc(x.label)}</b><small>${admTime(x.at)} · ${x.currency ? `${admMoney(x.amount, x.currency)} · ${x.provider === 'lava' ? 'lava.top' : 'ЮKassa'}` : `${fmt(x.stars)} ${pl(x.stars, 'звезда', 'звезды', 'звёзд')}`}${x.refunded ? (x.currency ? ' · деньги возвращены' : ' · звёзды возвращены') : ''}</small></div>${x.refunded ? '' : `<button class="btn adm-ref${A.refund === x.charge ? ' sure' : ''}" data-a="admRefund" data-c="${esc(x.charge)}">${A.refund === x.charge ? 'Точно вернуть?' : 'Вернуть'}</button>`}</div>`).join('') : ''}</div>` : ''}` : ''}
    ${A.log.length ? `<h3 class="adm-h">Журнал</h3><div class="adm-log">${A.log.slice(0, 20).map((e) => `<div><small>${admTime(e.at)} · ${esc(e.byNick || String(e.by))} → ${esc(e.toNick || String(e.to))}</small><b>${esc(e.text)}</b></div>`).join('')}</div>` : ''}`);
}
// Оплаты (admin/payments, game/payments.js paymentsReport): итоги по журналу транзакций, услуги за 30 дней, последние
// транзакции. Имя покупателя — к выдаче ему (там его покупки и «Вернуть»).
// сумма оплаты деньгами (game/money.js): копейки и центы → «449 ₽» / «$5.49»
const admMoney = (amount, cur) => (cur === 'USD' ? `$${(Math.abs(amount) / 100).toFixed(2)}` : `${fmt(Math.round(Math.abs(amount) / 100))} ₽`);
function admPayHtml(R) {
  if (!R) return '<div class="small muted adm-sel">Загрузка…</div>';
  const stars = (n) => `${fmt(n)} ${pl(n, 'звезда', 'звезды', 'звёзд')}`;
  // рубли (ЮKassa) и доллары (lava.top) — отдельной строкой под звёздами: валюты не складываются
  const money = (x) => [x.rub ? admMoney(x.rub, 'RUB') : '', x.usd ? admMoney(x.usd, 'USD') : ''].filter(Boolean).join(' · ');
  const tiles = R.periods.map((p) => `<div class="adm-tile"><small>${esc(p.label)}</small><b>${stars(p.net)}</b>${money(p) ? `<b>${money(p)}</b>` : ''}<span>${p.count} ${pl(p.count, 'покупка', 'покупки', 'покупок')} · ${p.buyers} ${pl(p.buyers, 'покупатель', 'покупателя', 'покупателей')}${p.refunds ? ` · возвраты ${fmt(p.refunds)}` : ''}${p.tests ? ` · тестовых ${p.tests}` : ''}</span></div>`).join('');
  const services = R.services.length ? `<h3 class="adm-h">Услуги за 30 дней</h3><div class="adm-log">${R.services.map((s) => `<div><small>${s.count} ${pl(s.count, 'покупка', 'покупки', 'покупок')}</small><b>${esc(s.label)} — ${[s.stars ? stars(s.stars) : '', money(s)].filter(Boolean).join(' · ') || stars(0)}</b></div>`).join('')}</div>` : '';
  const recent = R.recent.length
    ? `<h3 class="adm-h">Транзакции</h3><div class="adm-log">${R.recent.map((t) => `<div class="adm-tx k-${esc(t.kind)}"><small>${admTime(t.date)} · №${t.id} · ${esc(t.kindName)}${t.currency ? ` · ${t.provider === 'lava' ? 'lava.top' : 'ЮKassa'}` : ''}</small><b><button data-a="admWho" data-id="${t.user}">${esc(t.nick || String(t.user))}</button>${esc(t.label)}<span class="adm-st">${t.money ? esc(t.money) : `${t.stars < 0 ? '−' : '+'}${fmt(Math.abs(t.stars))}`}</span></b></div>`).join('')}</div>`
    : '<div class="small muted adm-sel">Транзакций пока нет</div>';
  return `<p class="small muted adm-sub">Звёзды за покупки по журналу транзакций — пришло за вычетом возвратов; рубли (ЮKassa) и доллары (lava.top) — отдельно. Тестовые покупки не считаются.</p>
    <button class="btn block adm-row" data-a="admPay">Обновить</button><div class="adm-tiles">${tiles}</div>${services}${recent}`;
}
// Игроки (admin/stats, server/game/analytics.js): сколько их и сколько заходит, возвращаются ли (по дню регистрации),
// где новички отваливаются (воронка за 30 дней) и сколько платят.
function admStatsHtml(R) {
  if (!R) return '<div class="small muted adm-sel">Загрузка…</div>';
  const pc = (x) => (x === null || x === undefined ? '—' : `${Math.round(x * 100)}%`);
  const o = R.overview, p = R.payments, rt = R.retention;
  const tile = (label, big, sub) => `<div class="adm-tile"><small>${label}</small><b>${big}</b><span>${sub}</span></div>`;
  const tiles = [
    tile('Игроков', fmt(o.players), `новых сегодня ${fmt(o.newToday)} · за 7 дней ${fmt(o.new7)}`),
    tile('Заходили сегодня', fmt(o.dau), `за 7 дней ${fmt(o.wau)} · за 30 дней ${fmt(o.mau)}`),
    tile('Вернулись на 2-й день', pc(rt.d1), `на 4-й ${pc(rt.d3)} · на 8-й ${pc(rt.d7)}`),
    tile('Платят', `${fmt(p.payers)} · ${pc(p.conversion)}`, `за 30 дней ${fmt(p.net30)} ⭐, за 7 — ${fmt(p.net7)} ⭐ · ${fmt(p.arppu)} ⭐ с платящего`),
  ].join('');
  const funnel = R.funnel.map((f, k) => `<div class="adm-fn"><div class="adm-fn-t"><span>${esc(f.label)}</span><b>${fmt(f.n)}</b><small>${pc(f.ofStart)}${k ? ` · от прошлого ${pc(f.ofPrev)}` : ''}</small></div>
    <i style="--w:${Math.max(0, Math.min(100, f.ofStart * 100)).toFixed(1)}%"></i></div>`).join('');
  const cell = (x) => (x === null ? '<td class="na">—</td>' : `<td style="--a:${(0.12 + x * 0.88).toFixed(2)}">${pc(x)}</td>`);
  const rows = [...rt.cohorts].reverse().map((c) => `<tr><th>${c.day.slice(8)}.${c.day.slice(5, 7)}</th><td>${fmt(c.n)}</td>${c.n ? cell(c.d1) + cell(c.d3) + cell(c.d7) : '<td class="na" colspan="3">никто не пришёл</td>'}</tr>`).join('');
  return `<p class="small muted adm-sub">Удержание и воронка считаются с 09.11.2026: у игроков до этого известны только день регистрации и последнего входа.</p>
    <button class="btn block adm-row" data-a="admStats">Обновить</button><div class="adm-tiles">${tiles}</div>
    <h3 class="adm-h">Новички за ${R.funnelDays} дней: где отваливаются</h3><div class="adm-funnel">${funnel}</div>
    ${R.skipped ? `<div class="small muted adm-sel">пропустили обучение: ${fmt(R.skipped)}</div>` : ''}
    <h3 class="adm-h">Возвращаются ли — по дню регистрации</h3>
    <table class="adm-ret"><tr><th>день</th><th>пришли</th><th>2-й день</th><th>4-й</th><th>8-й</th></tr>${rows}</table>
    ${admAdsHtml(R)}`;
}
// Рекламные ссылки (24.11.2026, server/game/analytics.js adStats): у каждого кода — сколько человек нажали «Старт» по ссылке
// t.me/<бот>?start=ad_<код>, сколько из них новых, сколько пришли в игру и как дошли по шагам новичка. Ниже — код и
// «Прислать пост»: бот присылает в личку пост с роликом и кнопкой на эту ссылку (admin/adpost, admin-panel.js adPost).
function admAdsHtml(R) {
  const A = admState();
  const ads = R.ads || [];
  const day = (t) => (t ? new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) : '');
  const n = (v, label) => `<span><b>${fmt(v || 0)}</b>${label}</span>`;
  // ссылки этого кода: сразу в игру (если в .env есть APP_SHORT_NAME) и через бота
  const links = (c) => [R.adBot && R.adApp ? `t.me/${R.adBot}/${R.adApp}?startapp=ad_${c}` : '', R.adBot ? `t.me/${R.adBot}?start=ad_${c}` : ''].filter(Boolean);
  const cards = ads.map((x) => `<div class="adm-err adm-ad"><b>ad_${esc(x.code)}</b>
      <small>${x.first ? `${day(x.first)}${day(x.last) !== day(x.first) ? ` — ${day(x.last)}` : ''} · ` : ''}нажатий «Старт» всего ${fmt(x.presses || 0)}</small>
      ${links(x.code).map((l) => `<small class="adm-ad-link">${esc(l)}</small>`).join('')}
      <div class="adm-ad-n">${n(x.users, 'нажали «Старт»')}${n(x.fresh, 'из них новых')}${n(x.joined, 'пришли в игру')}
      ${n(x.tutorial, 'прошли обучение')}${x.skip ? n(x.skip, 'пропустили обучение') : ''}${n(x.battle, 'первый бой')}${n(x.battle5, '5 боёв')}${n(x.pay, 'оплатили')}${n(x.active7, 'заходили за 7 дней')}</div>
      ${x.joined ? `<button class="btn block adm-ad-pl" data-a="admAdPlayers" data-code="${esc(x.code)}">${A.adOpen === x.code ? 'Скрыть игроков' : `Игроки по ссылке · ${fmt(x.joined)}`}</button>` : ''}
      ${A.adOpen === x.code ? admAdPlayersHtml(A.adList) : ''}</div>`).join('');
  const link = R.adBot ? `t.me/${esc(R.adBot)}?start=ad_<код>${R.adApp ? ` или сразу в игру t.me/${esc(R.adBot)}/${esc(R.adApp)}?startapp=ad_<код>` : ''}` : 'ссылка на бота ?start=ad_<код>';
  return `<h3 class="adm-h">Рекламные ссылки</h3>
    <p class="small muted adm-sub">${link} — код латиницей, цифрами и _ (до 24). Свой код на каждую рассылку: переходы считаются отдельно. Ссылка с новым кодом работает сразу — здесь она появится после первого перехода.</p>
    ${ads.length ? `<div class="adm-errs">${cards}</div>` : '<div class="small muted adm-sel">Переходов по рекламным ссылкам пока не было.</div>'}
    <div class="reflink adm-row"><input class="field" id="admad" placeholder="Код, например 1 или имя бота" value="${esc(A.adCode || '')}" autocomplete="off"><button class="btn primary" data-a="admAdPost">Прислать пост</button></div>
    <p class="small muted adm-sel">${A.adLink ? `Пост с кнопкой на ${esc(A.adLink)} — в чате с ботом: перешли его продавцу рассылки.` : 'Бот пришлёт тебе в личку рекламный пост с роликом и кнопкой «Играть бесплатно» на ссылку с этим кодом.'}</p>`;
}
// Игроки одной рекламной ссылки по отдельности (04.12.2026, admin/adplayers, admin-panel.js adPlayers): когда пришёл,
// когда заходил, сколько дней играл, уровень, кубки, бои, обучение, звёзды. Ник — к этому игроку в «Выдаче» (admWho).
function admAdPlayersHtml(L) {
  if (!L) return '<div class="small muted adm-sel">Загрузка…</div>';
  const DAY = 864e5, start = new Date(L.now); start.setHours(0, 0, 0, 0);
  const hm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const seen = (t) => {
    if (!t) return '—';
    if (L.now - t < 5 * 60e3) return 'сейчас в игре';
    if (t >= start.getTime()) return `сегодня в ${hm(t)}`;
    if (t >= start.getTime() - DAY) return `вчера в ${hm(t)}`;
    const d = Math.floor((start.getTime() - t) / DAY) + 1;
    return `${d} ${pl(d, 'день', 'дня', 'дней')} назад`;
  };
  const TUT = { done: 'обучение пройдено', skip: 'обучение пропущено' };
  const rows = L.players.map((p) => `<div class="adm-tx adm-adp"><small>пришёл ${admTime(p.at)} · заходил ${seen(p.lastSeen)} · ${p.days} ${pl(p.days, 'день', 'дня', 'дней')} в игре</small>
      <b><button data-a="admWho" data-id="${p.id}">${esc(p.nick || String(p.id))}</button>${p.username ? `<span class="adm-adp-un">@${esc(p.username)}</span>` : ''}${p.paid ? `<span class="adm-st">+${fmt(p.paid)} ⭐</span>` : ''}</b>
      <small>ур. ${p.level} · кубки ${fmt(p.trophies)} · ${esc(p.island)} · боёв ${fmt(p.battles)}${p.battles ? `, побед ${fmt(p.wins)}` : ''} · тянок ${fmt(p.cards)} · ${TUT[p.tutorial] || (p.pulled ? 'обучение не прошёл' : 'ещё не крутил')}</small></div>`).join('');
  return `<div class="adm-log adm-adpl">${rows || '<div class="small muted">Пока никого</div>'}</div>
    ${L.total > L.players.length ? `<div class="small muted adm-sel">Показаны последние ${L.players.length} из ${fmt(L.total)}</div>` : ''}
    ${L.waiting ? `<div class="small muted adm-sel">Ещё ${fmt(L.waiting)} нажали «Старт», но игру так и не открыли</div>` : ''}`;
}
// Ошибки у игроков (admin/errors, server/game/errors.js): виды за неделю, свежие сверху. Имя игрока — к выдаче ему.
function admErrorsHtml(G) {
  const KIND = { error: 'Ошибка', promise: 'Ошибка', reload: 'Перезагрузка' };
  const many = (list) => list.map((x) => `${esc(x.k)}${list.length > 1 ? ` (${x.n})` : ''}`).join(', ');
  const body = !G ? '<div class="small muted adm-sel">Загрузка…</div>'
    : !G.length ? '<div class="small muted adm-sel">За неделю ошибок не было</div>'
    : G.map((g) => `<div class="adm-err">
        <b><span class="adm-kind k-${esc(g.kind)}">${KIND[g.kind] || 'Ошибка'}</span>${esc(g.msg)}</b>
        <small>${fmt(g.n)} ${pl(g.n, 'раз', 'раза', 'раз')} · ${g.users} ${pl(g.users, 'игрок', 'игрока', 'игроков')} · последний ${admTime(g.last)}</small>
        ${g.places.length ? `<small>Где: ${many(g.places)}</small>` : ''}
        <small>Телефоны: ${many(g.devices)}</small>
        <div class="adm-who">${g.players.map((p) => `<button data-a="admWho" data-id="${p.id}">${esc(p.nick || String(p.id))}</button>`).join('')}</div>
        ${g.src || g.stack ? `<details><summary>Подробнее</summary><pre>${esc([g.src, g.stack, g.ver && `версия ${g.ver}`].filter(Boolean).join('\n'))}</pre></details>` : ''}
      </div>`).join('');
  return `<p class="small muted adm-sub">Сбои, которые игра сама прислала с телефонов игроков за неделю.</p>
    <button class="btn block adm-row" data-a="admErrors">Обновить</button><div class="adm-errs">${body}</div>`;
}
// Тест (admin/beta, server/game/beta.js): закрытый тест нового. Что сейчас видят только тестеры и админы (и кнопка
// «Открыть всем»), список тестеров: добавить по нику, @нику или id, убрать. Опасные кнопки — в два нажатия.
function admBetaHtml(A) {
  const B = A.beta;
  if (!B) return '<div class="small muted adm-sel">Загрузка…</div>';
  const row = (p, act, label, sure) => `<div class="adm-p"><span class="adm-ava">${playerAva(p)}</span><div class="grow"><b>${esc(p.nick || '—')}</b><small>${p.username ? `@${esc(p.username)} · ` : ''}id ${p.id}</small></div><button class="btn adm-bt${sure ? ' sure' : ''}" data-a="${act}" data-id="${p.id}">${sure ? 'Точно?' : label}</button></div>`;
  const feats = B.features.map((f) => {
    const sure = A.betaSure === `open:${f.id}`;
    return `<div class="adm-p"><div class="grow"><b>${esc(f.label)}</b><small>${f.open ? 'открыто всем игрокам' : 'видят только тестеры и админы'}</small></div><button class="btn adm-bt${f.open ? '' : ' primary'}${sure ? ' sure' : ''}" data-a="admBetaOpen" data-v="${esc(f.id)}">${sure ? 'Точно? Нажми ещё раз' : f.open ? 'Закрыть' : 'Открыть всем'}</button></div>`;
  }).join('');
  return `<p class="small muted adm-sub">Закрытый тест: новое видят только тестеры и админы, пока не откроешь всем.${B.gate ? '' : ' На этом сервере тест выключен — новое видят все.'}</p>
    <div class="adm-list">${feats}</div>
    <h3 class="adm-h">Тестеры · ${B.testers.length}</h3>
    <div class="reflink adm-row"><input class="field" id="admb" placeholder="Ник, @ник в Telegram или id" value="${esc(A.bq || '')}" autocomplete="off"><button class="btn primary" data-a="admBetaAdd">Добавить</button></div>
    ${A.betaFound ? `<div class="small muted adm-sel">Нашлось несколько — выбери, кого добавить:</div><div class="adm-list adm-row">${A.betaFound.map((p) => row(p, 'admBetaAdd', 'Добавить')).join('')}</div>` : ''}
    ${B.testers.length ? `<div class="adm-list">${B.testers.map((p) => row(p, 'admBetaDel', 'Убрать', A.betaSure === `del:${p.id}`)).join('')}</div>` : '<div class="small muted adm-sel">В списке пока никого. Админы видят новое и без списка.</div>'}
    <p class="small muted adm-sel adm-note">Тестер увидит новое, когда заново откроет игру или сделает в ней любое действие.</p>
    ${A.log.length ? `<h3 class="adm-h">Журнал</h3><div class="adm-log">${A.log.slice(0, 12).map((e) => `<div><small>${admTime(e.at)} · ${esc(e.byNick || String(e.by))} → ${esc(e.toNick || String(e.to))}</small><b>${esc(e.text)}</b></div>`).join('')}</div>` : ''}`;
}
// Почта в админке (17.11.2026, game/mail.js): письмо всем или игроку — заголовок, текст, по желанию английский вариант и награда.
// Отправка — в два нажатия: первое показывает, как письмо увидит игрок, второе отправляет. Ниже — отправленные: сколько игроков
// его видят, прочитали, забрали; «Отозвать» (тоже в два нажатия) — письмо пропадает у всех, незабранная награда сгорает.
const admMailForm = (A) => A.mf || (A.mf = { to: 'all', q: '', found: null, target: null, title: '', body: '', titleEn: '', bodyEn: '', en: false,
  r: { iskry: '', ticketsVerse: '', ticketsStd: '', essence: '' }, pickRar: 'epic', pickN: '', days: '', newToo: false, sure: false, revoke: 0 });
// значения полей — в состояние перед перерисовкой (она пересоздаёт поля); keepSure — не сбрасывать «точно отправить»
function admMailSync(keepSure = false) {
  const f = admMailForm(admState());
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : null; };
  for (const [id, k] of [['amq', 'q'], ['amt', 'title'], ['amb', 'body'], ['amte', 'titleEn'], ['ambe', 'bodyEn'], ['amd', 'days'], ['amp', 'pickN']]) { const x = val(id); if (x !== null) f[k] = x; }
  for (const k of Object.keys(f.r)) { const x = val(`amr-${k}`); if (x !== null) f.r[k] = x; }
  if (!keepSure) { f.sure = false; f.revoke = 0; }
  return f;
}
function admMailReward(f) {
  const r = {};
  for (const [k, x] of Object.entries(f.r)) if (String(x).trim()) r[k] = Number(x);
  if (String(f.pickN).trim()) r.pick = { rarity: f.pickRar, n: Number(f.pickN) };
  return r;
}
function admMailHtml(A) {
  const M = A.mail;
  if (!M) return '<div class="small muted adm-sel">Загрузка…</div>';
  const f = admMailForm(A);
  const chips = (items, act, cur) => `<div class="tabs adm-chips">${items.map(([v, label]) => `<button class="${v === cur ? 'on' : ''}" data-a="${act}" data-v="${esc(v)}">${label}</button>`).join('')}</div>`;
  const pRow = (p, on) => `<div class="adm-p${on ? ' on' : ''}"${on ? '' : ` data-a="admMailPick" data-id="${p.id}"`}><span class="adm-ava">${playerAva(p)}</span><div class="grow"><b>${esc(p.nick || '—')}</b><small>${p.username ? `@${esc(p.username)} · ` : ''}id ${p.id}</small></div>${on ? '<button class="btn adm-bt" data-a="admMailUnpick">Другой</button>' : ''}</div>`;
  const to = f.to === 'all'
    ? `<label class="am-check"><input type="checkbox" data-a="admMailNew"${f.newToo ? ' checked' : ''}><span>и тем, кто придёт, пока письмо действует</span></label>`
    : f.target ? `<div class="adm-list adm-row">${pRow(f.target, true)}</div>`
      : `<div class="reflink adm-row"><input class="field" id="amq" placeholder="Ник, @ник в Telegram или id" value="${esc(f.q)}" autocomplete="off"><button class="btn" data-a="admMailFind">Найти</button></div>`
        + (f.found ? (f.found.length ? `<div class="adm-list adm-row">${f.found.map((p) => pRow(p)).join('')}</div>` : '<div class="small muted adm-sel">Никого не нашли</div>') : '');
  const rw = M.kinds.filter((k) => !k.rarity).map((k) => `<label class="am-rw"><span>${esc(k.label)}</span><input class="field" id="amr-${k.id}" inputmode="numeric" placeholder="0" value="${esc(f.r[k.id] ?? '')}" autocomplete="off"><small>до ${fmt(k.max)}</small></label>`).join('');
  const pk = M.kinds.find((k) => k.rarity);
  const pick = pk ? `<div class="am-pick"><span class="am-pick-h">${esc(pk.label)}</span>${chips(['epic', 'legendary', 'mythic'].map((r) => [r, `<span style="color:var(--r-${r})">${S.roster.rarity[r].label}</span>`]), 'admMailRar', f.pickRar)}
    <label class="am-rw"><span>Сколько тянок</span><input class="field" id="amp" inputmode="numeric" placeholder="0" value="${esc(f.pickN)}" autocomplete="off"><small>до ${pk.max}</small></label></div>` : '';
  const reward = admMailReward(f);
  const days = Number(f.days) || M.days;
  const preview = f.sure ? `<div class="am-prev"><small>Так письмо увидит игрок:</small>${mailLetterCard({ raw: { title: f.title.trim(), body: f.body.trim(), from: 'Команда UWU' }, at: now(), expiresAt: now() + days * 864e5, reward: Object.keys(reward).length ? reward : null, claimed: false }, true)}</div>` : '';
  const sum = (r) => (r ? mailRewardPills(r).map((p) => `<i>${p}</i>`).join('') : '<em>без награды</em>');
  const sentRow = (m) => `<div class="adm-p am-sent${m.revoked || m.expired ? ' off' : ''}"><div class="grow"><b>${esc(m.title)}</b>
      <small>${m.to ? `игроку ${esc(m.toNick || String(m.to))}` : `всем${m.newToo ? ' и новым' : ''}`} · ${admTime(m.at)}${m.byNick ? ` · ${esc(m.byNick)}` : ''}${m.revoked ? ' · отозвано' : m.expired ? ' · срок вышел' : ` · до ${admTime(m.expiresAt)}`}</small>
      <span class="ml-pills">${sum(m.reward)}</span>
      <small>видят ${fmt(m.reach)} · прочитали ${fmt(m.reads)}${m.reward ? ` · забрали ${fmt(m.claims)}` : ''}</small></div>
    ${m.revoked || m.expired ? '' : `<button class="btn adm-bt${f.revoke === m.id ? ' sure' : ''}" data-a="admMailRevoke" data-id="${m.id}">${f.revoke === m.id ? 'Точно отозвать?' : 'Отозвать'}</button>`}</div>`;
  return `<p class="small muted adm-sub">Письмо от команды игры — всем или одному игроку, с наградой или без. Игрок читает его в почте (конверт вверху) и забирает награду сам.</p>
    <h3 class="adm-h">Кому</h3>${chips([['all', `Всем · ${fmt(M.players)}`], ['one', 'Одному игроку']], 'admMailTo', f.to)}${to}
    <h3 class="adm-h">Письмо</h3>
    <input class="field am-title" id="amt" maxlength="80" placeholder="Заголовок" value="${esc(f.title)}" autocomplete="off">
    <textarea class="field am-body" id="amb" maxlength="2000" rows="5" placeholder="Текст письма">${esc(f.body)}</textarea>
    <button class="btn adm-bt am-en-b" data-a="admMailEn">${f.en ? 'Убрать английский' : '+ По-английски — для игроков с английским'}</button>
    ${f.en ? `<input class="field am-title" id="amte" maxlength="80" placeholder="Title in English" value="${esc(f.titleEn)}" autocomplete="off"><textarea class="field am-body" id="ambe" maxlength="2000" rows="4" placeholder="Text in English">${esc(f.bodyEn)}</textarea>` : ''}
    <h3 class="adm-h">Награда <small>— пустые поля не идут; без награды — просто письмо</small></h3>
    <div class="am-rws">${rw}</div>${pick}
    <div class="am-rws"><label class="am-rw"><span>Срок, дней</span><input class="field" id="amd" inputmode="numeric" placeholder="${M.days}" value="${esc(f.days)}" autocomplete="off"><small>до ${M.maxDays}</small></label></div>
    ${preview}
    <button class="btn primary block am-send${f.sure ? ' sure' : ''}" data-a="admMailSend">${f.sure ? (f.to === 'all' ? `Точно отправить всем · ${fmt(M.players)}` : `Точно отправить: ${esc(f.target?.nick || '')}`) : 'Посмотреть и отправить'}</button>
    ${M.sent.length ? `<h3 class="adm-h">Отправленные</h3><div class="adm-list">${M.sent.map(sentRow).join('')}</div>` : ''}`;
}
// Enter в полях админки — как кнопка рядом
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const act = { admq: 'admFind', admc: 'admCardFind', admn: 'admGive', admb: 'admBetaAdd', amq: 'admMailFind' }[e.target?.id];
  if (act) { e.preventDefault(); H[act]({}); }
});

async function loadRef(silent = false) {
  // профиль собирают и заранее, и по нескольку раз (листание вкладок): запрос уже идёт — второй не нужен; тихий (для
  // спрятанной страницы) после неудачи — не чаще раза в минуту
  if (S.refBusy || (silent && Date.now() - (PV.ask.ref || 0) < 60000)) return;
  if (silent) PV.ask.ref = Date.now();
  S.refBusy = true;
  // ссылка для друзей меняет в профиле только панель «Позови друга» — она и обновляется на месте. До 20.11.2026 здесь было
  // render(true): вся страница рисовалась второй раз через ~50 мс после первой и въезжала заново (рывок вбок на 29 px,
  // блоки гасли и всплывали) — «когда вкладку профиля открываешь тряска идет». Панели на экране нет (другой раздел
  // профиля) — ничего не делаем: ссылку возьмёт следующий показ
  try {
    S.ref = await api('ref', {}, silent ? { silent: true } : undefined);
    const el = S.tab === 'profile' ? $('#content .inv2') : null;
    if (!el) return;
    el.innerHTML = inviteInner(S.ref);
    // пришла посреди входа страницы — заголовок панели доигрывает появление по словам с того же места, что и вся страница
    if (ENTER && $('#content')?.classList.contains('enter')) {
      el.querySelectorAll('h3').forEach((h) => fx.split(h));
      for (const ch of el.children) fx.enterCatchUp(ch, performance.now() - ENTER.t);
    }
  } catch {} finally { S.refBusy = false; }
}

function openPicker({ title, ids, action, extra = '' }) {
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${esc(title)}</h2>${extra}
    <div class="grid pick-grid">${ids.map((id) => `<div data-a="${action}" data-id="${id}">${cardHtml(id)}</div>`).join('')}</div>`);
}

const unlockedIds = () => S.roster.cards.filter((c) => S.me.cards[c.id]?.unlocked)
  .sort((a, b) => S.me.cards[b.id].stats.beauty - S.me.cards[a.id].stats.beauty).map((c) => c.id);

// i18n:on
// ---------- выборы наград ----------
// first — какую награду выбирать первой (путь наград: свою, а не самую старую из ждущих; разбор пути 27.11.2026)
function openClaims(first) {
  const m = S.me;
  if (!m.claims.length) return closeSheet();
  const c = (first && m.claims.find(first)) || m.claims[0];
  const label = S.roster.rarity[c.rarity].label;
  openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button>
    <h2>${c.full ? `${$t('{0} на выбор', label)}` : `${$t('{0} оск. {1} на выбор', c.count, label)}`}</h2>
    <div class="small muted" style="margin-bottom:10px">${m.claims.length > 1 ? `${$t('Ещё наград после этой: {0}.', m.claims.length - 1)} ` : ''}${c.full ? $t('Тянка откроется сразу (если уже есть — придут её осколки).') : $t('Осколки придут выбранной тянке.')}</div>
    <div class="grid">${c.options.map((id) => `<div data-a="claimPick" data-claim="${c.id}" data-id="${id}">${cardHtml(id)}</div>`).join('')}</div>`);
}

// ---------- оверлей ----------
function openSheet(html, verse = '') {
  pvFinish(); // посреди листания вкладок — страницы сразу на место
  // Тот же экран (тот же заголовок) обновляется на месте, без повторного въезда и прокрутки наверх.
  const title = (html.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || '';
  const key = title && `${verse}:${title}`;
  const sheet = $('#overlay .sheet');
  if (sheet && key && key === S.sheetKey) {
    const top = sheet.scrollTop;
    sheet.innerHTML = html;
    sheet.classList.add('swap');
    sheet.scrollTop = top;
  } else {
    const skin = verse ? ` data-verse="${verse}" style="--verse-art:url('/verses/card/${verse}.webp?v=1')"` : '';
    const wrapHtml = `<div class="sheet-wrap" data-a="sheetBg"><div class="sheet${verse ? ' card-sheet' : ''}"${skin}>${html}</div></div>`;
    // окно над окном (sheetKeep ниже): нынешнее окно, попросившее подождать, остаётся под новым
    const ov = $('#overlay'), front = ov.querySelector(':scope > .sheet-wrap:not(.sheet-under)');
    let under = ov.querySelector(':scope > .sheet-wrap.sheet-under');
    if (keepNext && front && !under) {
      under = front;
      under.classList.add('sheet-under');
      under.inert = true;
      under.setAttribute('aria-hidden', 'true');
      underKey = S.sheetKey;
    }
    keepNext = false;
    if (under) {
      // окно поверх ожидающего сменилось другим (лайк перерисовал карточку, из карточки открыли обмен) — ожидающее ждёт
      // дальше, а отметка «закрытие вернёт в путь» переходит к новому окну
      const mark = front && front !== under ? front.querySelector(':scope > .sheet')?.dataset.road : '';
      for (const c of [...ov.children]) if (c !== under) c.remove();
      under.insertAdjacentHTML('beforebegin', wrapHtml);
      const wrap = under.previousElementSibling, sh = wrap.querySelector(':scope > .sheet');
      if (mark) sh.dataset.road = mark;
      sheetSoftIn(wrap, sh);
    } else ov.innerHTML = wrapHtml;
    fx.revealText($('#overlay .sheet'));
  }
  S.sheetKey = key;
  fx.liveLoops(); // итог боя: проводница на картинке моргает и машет
  $('#overlay .sheet .statl')?.querySelectorAll(':scope > *').forEach((x, k) => x.style.setProperty('--k', k));
  syncBack();
  tut.refresh();
  sheetUnder();
}
// Окно над окном (28.11.2026, хозяин игры прислал запись перехода «путь наград → карточка друга → обратно»: «сделай более
// плавный не резкий переход с мягкой анимацией»). Было: карточка заменяла окно пути целиком — путь пропадал за один кадр,
// а карточка появлялась уже почти на месте (её въезд успевал пройти, пока рисовался тяжёлый первый кадр); после закрытия
// на миг показывалась арена, и путь собирался заново рывком — картинки островов догружались. Теперь окно, которое
// попросило подождать (sheetKeep — перед открытием следующего), остаётся в #overlay под новым как есть — с прокруткой,
// роликом острова и картинками: класс sheet-under (z-index 19 — под окнами; не нажимается, inert). Новое окно встаёт
// в #overlay первым — $('#overlay .sheet') и прочие поиски нынешнего окна находят его — и въезжает с первого нарисованного
// кадра (sheetSoftIn), подложка мягко притемняет путь. sheetBack — новое окно уезжает вниз и гаснет над ожидающим (по
// смахиванию оно уже уехало само), ожидающее снова становится нынешним. Окна поверх ожидающего могут сменять друг друга —
// ожидающее ждёт; closeSheet (уход со страницы, бой, вкладка) убирает все. Только transform и opacity.
let keepNext = false, underKey = '', backing = null;
function sheetKeep(on = true) { keepNext = !!on; }
// Затемнение окна — отдельным слоем (.sheet-dim, цвет — подложка окна из темы; подложка самого окна на это время прозрачная):
// при въезде и уходе гаснет и проявляется только оно, а само окно едет плотным. Прозрачность всего окна делала карточку
// полупрозрачной — первые доли секунды она «призраком» шла поверх пути.
function sheetDim(wrap) {
  let dim = wrap.querySelector(':scope > .sheet-dim');
  if (!dim) {
    dim = document.createElement('i');
    dim.className = 'sheet-dim';
    dim.setAttribute('aria-hidden', 'true');
    dim.style.background = getComputedStyle(wrap).backgroundColor;
    wrap.style.background = 'transparent';
    wrap.prepend(dim);
  }
  return dim;
}
// въезд окна над ожидающим — с первого нарисованного кадра (двойной requestAnimationFrame): до него окно стоит за краем,
// а затемнение прозрачно, поэтому тяжёлый первый кадр (большая карта, рамка, картинки) не съедает начало въезда
function sheetSoftIn(wrap, sh) {
  if (fx.reduced || !sh) return;
  wrap.style.animation = 'none';
  sh.style.animation = 'none';
  const dim = sheetDim(wrap);
  dim.style.opacity = '0';
  sh.style.transform = 'translateY(100%)';
  sh.style.willChange = 'transform'; // слой окна растрируется заранее — первые кадры въезда не ждут отрисовки картинок
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!wrap.isConnected) return;
    dim.style.opacity = '';
    sh.style.transform = '';
    dim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    sh.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(-8px)', offset: 0.7 }, { transform: 'none' }],
      { duration: 560, easing: 'cubic-bezier(.22, .8, .3, 1)' }).finished.catch(() => {}).then(() => {
      sh.style.willChange = '';
      if (backing === wrap) return; // уже уезжает — затемнение нужно ему
      dim.remove();
      wrap.style.background = '';
    });
  }));
}
// закрыть нынешнее окно и вернуть ожидающее под ним; false — ожидающего нет (зовущий решает сам). then — когда ожидающее
// снова нынешнее (окно уехало; закрыли всё раньше — не зовётся): обход листа Бездны из её окна «?» начинается по нему, а не
// по часам — уход окна на медленном телефоне длится дольше своих 0,36 с
function sheetBack(then) {
  const ov = $('#overlay'), under = ov.querySelector(':scope > .sheet-wrap.sheet-under');
  if (!under) return false;
  keepNext = false;
  const front = ov.querySelector(':scope > .sheet-wrap:not(.sheet-under)');
  const done = () => {
    backing = null;
    if (!under.isConnected) return; // всё уже закрыто (closeSheet)
    for (const c of [...ov.children]) if (c !== under) c.remove();
    under.classList.remove('sheet-under');
    under.inert = false;
    under.removeAttribute('aria-hidden');
    S.sheetKey = underKey;
    syncBack();
    tut.refresh();
    sheetUnder();
    fx.liveLoops();
    then?.();
  };
  const sh = front?.querySelector(':scope > .sheet');
  if (!front || !sh || front.dataset.swiped || fx.reduced) { done(); return true; }
  // уезжает от того места, где стоит сейчас (могли закрыть, пока окно ещё въезжало), — вниз за край; подложка гаснет.
  // Нажатия на это время ловит само уезжающее окно и ничего не делает (sheet-leaving: кнопки внутри не нажимаются, нажатие
  // по подложке — dismissSheet, который молчит, пока backing): сквозь него и ожидающее окно они ушли бы в страницу под ними
  backing = front;
  front.classList.add('sheet-leaving');
  if (front.contains(document.activeElement)) document.activeElement.blur();
  const dim = sheetDim(front);
  const t0 = getComputedStyle(sh).transform, o0 = getComputedStyle(dim).opacity;
  [...front.getAnimations(), ...sh.getAnimations(), ...dim.getAnimations()].forEach((a) => a.cancel());
  sheetUnderOff();
  dim.animate([{ opacity: o0 }, { opacity: 0 }], { duration: 360, easing: 'ease-in-out', fill: 'forwards' });
  sh.animate([{ transform: t0 === 'none' ? 'none' : t0 }, { transform: 'translateY(100%)' }], { duration: 360, easing: 'cubic-bezier(.4, 0, .7, .4)', fill: 'forwards' })
    .finished.catch(() => {}).then(done);
  return true;
}
// Окно закрывает сам игрок: крестик, смахивание вниз, нажатие по фону, «Назад» Telegram. Карточка тянки, открытая из
// итога круток (pullCard), закрывается обратно в итог: окно одно, и иначе итог с «Ещё 10» и «Похвастаться» пропадал.
// Переходы из карточки («В команду», «В кузню», вкладки) зовут closeSheet — они уводят со страницы, итог не нужен.
function dismissSheet() {
  if (backing) return; // окно уже уезжает к ожидающему под ним (sheetBack) — второе «назад» не закрывает и его
  // выбор тянки и карточка друга, открытые из пути наград, закрываются обратно в путь (разбор пути 27.11.2026; невыбранное
  // ждёт на арене); путь ждал под ними (sheetKeep) — возвращается как был
  if (road.dismiss()) return;
  // окно «Как устроена Бездна» закрывается обратно в лист (лист ждал под ним — sheetKeep в abyss.js howSheet)
  if (abyss.dismiss()) return;
  // выбор авы, титула или рамки, открытый из окна «Профиль», закрывается обратно в окно (S.peBack, 26.11.2026)
  if (S.peBack && $('#overlay .sheet.pe-pick')) {
    const swiped = !!$('#overlay .sheet-wrap')?.dataset.swiped;
    swiped ? openProfEdit() : sheetSwap(() => openProfEdit());
    return;
  }
  // карточка игрока, открытая из общего чата (ава автора, «Профиль» в меню сообщения), закрывается обратно в чат — как «назад»
  // в Telegram (world-chat.js ставит S.wcReturn — окно карточки; другое окно на его месте — метка просто снимается)
  const wc = S.wcReturn;
  S.wcReturn = null;
  if (wc && $('#overlay .sheet') === wc) { closeSheet(); worldChat.open(); return; }
  const back = S.pullBack;
  if (back && $('#overlay .sheet.card-sheet')) {
    S.pullBack = null;
    // большая карта улетает обратно в свою клетку итога (cardFly); смахнутое окно уже уехало — без полёта
    const big = $('#overlay .card-sheet .detail .card');
    const src = big && !$('#overlay .sheet-wrap')?.dataset.swiped ? flySrc(big) : null;
    sheetSwap(() => {
      openSheet(back.html);
      const sh = $('#overlay .sheet');
      if (sh) { sh.classList.add('ux-back'); sh.scrollTop = back.top; } // итог возвращается как был: карты не раздаются заново
      pullSummary(); // нажали по карте, пока сводка ещё не дописана под сеткой или не проявлена (под ux-back — сразу, без движения)
    }, '.detail .card');
    if (src) cardFly(src, $(`#overlay .pull-res .flip[data-i="${back.i}"] .front .card`), 500);
    return;
  }
  // карточка, открытая из сетки коллекции (H.card): большая карта летит обратно в свою клетку, если та видна на экране;
  // смахнутое окно уже уехало — без полёта. Большая карта в уезжающем «призраке» окна прячется
  const home = S.cardHome;
  if (home && S.lastCard === home.id && $('#overlay .sheet.card-sheet')) {
    const big = $('#overlay .card-sheet .detail .card');
    const src = big && !$('#overlay .sheet-wrap')?.dataset.swiped ? flySrc(big) : null;
    closeSheet();
    const tile = $(`#content .album-grid > [data-id="${home.id}"]:not([hidden]) .card`);
    const r = tile?.getBoundingClientRect();
    if (src && r?.width && r.bottom > 0 && r.top < innerHeight) {
      document.querySelectorAll('.sheet-ghost .detail .card').forEach((x) => { x.style.visibility = 'hidden'; });
      cardFly(src, tile, 420);
    }
    return;
  }
  // закрыли итог круток — карты улетают во вкладку «Коллекция» (fx.cardsTo); «Ещё 10» и переходы — без полёта
  const fly = $('#overlay .pull-res') ? pullFly() : null;
  closeSheet();
  if (fly?.list.length) fx.cardsTo(fly.list, navCollection, fly.label);
}
// Карты итога (разбор круток 16.11.2026, пункт 11): копии для полёта во вкладку «Коллекция», а на месте они прячутся —
// закрывающееся окно уезжает уже без них. Летят все: и новые, и те, что дали осколки (сначала летели только новые —
// «не улетает чото после готово»: у хозяина игры в десятках новых не было). Метка над вкладкой — pullFlyLabel.
function pullFly() {
  const res = S.lastPull || [], list = [];
  for (const f of document.querySelectorAll('#overlay .pull-res .flip[data-i]')) {
    const src = res[+f.dataset.i] && flyCardSrc(f.querySelector('.front .card'));
    if (src) { list.push(src); f.style.visibility = 'hidden'; }
  }
  return { list, label: pullFlyLabel(res) };
}
// метка над вкладкой «Коллекция» после полёта: «+3» — столько новых карт (впервые в коллекции или открытые), а без новых —
// значок осколка лучшей редкости и сколько осколков пришло
function pullFlyLabel(res) {
  const fresh = new Set(res.filter((r) => r.isNew || r.unlocked).map((r) => r.id)).size;
  if (fresh) return `+${fresh}`;
  const shards = res.reduce((s, r) => s + (r.shards || 0), 0);
  const best = res.map((r) => S.CARDS[r.id]?.rarity).filter(Boolean).sort((a, b) => rIdx(a) - rIdx(b))[0] || 'common';
  return shards ? `${ICON.shardOf(`var(--r-${best})`)}+${fmt(shards)}` : '';
}
// копия карты для полёта (fx.cardsTo): размер текста и скругление — как у неё на месте (их задаёт окружение), без роликов
function flyCardSrc(card) {
  const rect = card?.getBoundingClientRect();
  if (!rect?.width) return null;
  const cs = getComputedStyle(card), node = card.cloneNode(true);
  node.querySelectorAll('video').forEach((v) => v.remove());
  node.querySelectorAll('[data-a]').forEach((x) => x.removeAttribute('data-a'));
  node.style.cssText += `;font-size:${cs.fontSize};border-radius:${cs.borderRadius};width:100%;margin:0`;
  return { node, rect };
}
const navCollection = () => $('.nav [data-t="collection"] .nav-icon');
// Итог круток ⇄ карточка тянки (16.11.2026, «сделай плавную анимацию с скейлом, когда нажимаешь на карту после открытия»,
// потом «всё равно резко анимация идёт, а не плавно»): новое окно не въезжает снизу, а проявляется поверх прежнего —
// прежнее остаётся копией под ним (z-index 19, под окнами) и гаснет; карта при этом летит отдельным слоем (cardFly).
// Копия — как «призрак» в closeSheet: без обработчиков и роликов; hide — что в ней спрятать (летящую карту).
// Смахнутое окно уже уехало — без копии.
function sheetSwap(open, hide = '') {
  const old = $('#overlay .sheet-wrap');
  const ghost = old && !old.dataset.swiped && !fx.reduced ? old.cloneNode(true) : null;
  if (ghost) {
    ghost.classList.add('ux-swap-ghost');
    ghost.removeAttribute('data-a');
    ghost.querySelectorAll('[data-a], video').forEach((x) => (x.tagName === 'VIDEO' ? x.remove() : x.removeAttribute('data-a')));
    if (hide) ghost.querySelectorAll(hide).forEach((x) => { x.style.visibility = 'hidden'; });
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    document.body.append(ghost);
    setTimeout(() => ghost.remove(), 460); // гаснет за .42 с (CSS) — удаляется после
  }
  open();
  if (!ghost) return;
  const wrap = $('#overlay .sheet-wrap'), sheet = $('#overlay .sheet');
  if (sheet) sheet.style.animation = 'none';
  if (wrap) { wrap.style.animation = 'none'; wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 60, easing: 'ease-out', fill: 'backwards' }); }
}
// Что полетит: копия большой карты с её размером и местом на экране — снимается, пока карта ещё в окне.
const flySrc = (card) => ({ node: card.cloneNode(true), w: card.offsetWidth, from: card.getBoundingClientRect() });
// Карта летит отдельным слоем над окнами (z-index 25) из прямоугольника src.from на место target: копия большой карты в
// обёртке .card-sheet .detail — стили места те же (кегль, число, аура). Цель на время полёта скрыта, по прилёте копия
// растворяется в ней (прячет разницу наклона «покачивания» и вида мелкой карты). Только transform и opacity; кривая с
// мягким стартом — прежняя (.2, .9, …) проходила 70 % пути за 0,12 с и читалась как рывок. Прежний полёт снимается.
function cardFly(src, target, ms = 560) {
  document.querySelectorAll('.ux-fly').forEach((f) => { f.getAnimations().forEach((a) => a.cancel()); f.remove(); });
  if (!src || !target || !src.from?.width || !src.w || fx.reduced) return;
  const to = target.getBoundingClientRect();
  if (!to.width) return;
  const tcx = to.left + to.width / 2, tcy = to.top + to.height / 2;
  const fcx = src.from.left + src.from.width / 2, fcy = src.from.top + src.from.height / 2;
  const fly = document.createElement('div');
  fly.className = 'ux-fly card-sheet';
  fly.setAttribute('aria-hidden', 'true');
  fly.innerHTML = '<div class="detail"><div></div></div>';
  src.node.querySelectorAll('video').forEach((v) => v.remove());
  src.node.removeAttribute('data-a');
  fly.firstChild.firstChild.append(src.node);
  fly.style.cssText = `width:${src.w}px;left:${(tcx - src.w / 2).toFixed(1)}px;top:${tcy.toFixed(1)}px`;
  document.body.append(fly);
  fly.style.marginTop = `${(-fly.offsetHeight / 2).toFixed(1)}px`; // по центру цели
  target.style.visibility = 'hidden';
  const k0 = src.from.width / src.w, k1 = target.offsetWidth / src.w;
  const a = fly.animate([{ transform: `translate(${(fcx - tcx).toFixed(1)}px, ${(fcy - tcy).toFixed(1)}px) scale(${k0.toFixed(4)})` },
    { transform: `scale(${k1.toFixed(4)})` }], { duration: ms, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'forwards' });
  const done = () => { fly.getAnimations().forEach((x) => x.cancel()); fly.remove(); target.style.visibility = ''; };
  a.finished.then(() => {
    target.style.visibility = '';
    return fly.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }).finished;
  }).then(done, done);
}
// Галерея артов (16.11.2026, разбор коллекции: «игра про арты, а смотреть их можно только в рамке карточки»): арт открытой
// карты на весь экран; листание — пальцем вбок или стрелками (на компьютере), по открытым картам в том порядке, что на
// экране коллекции; нажатие — спрятать или показать подписи; у преображённой со вторым артом — «Арт 1 / Арт 2» (сначала тот,
// что выбран на карте; с «Отключить 18+ арты» второго нет). Страница и окна под галереей не рисуются (fx.sceneCover),
// двигаются только transform и opacity; прежний кадр снимается, когда его анимация кончилась.
function openGallery(ids, at = 0) {
  if (!ids.length || S.galClose) return;
  const el = document.createElement('div');
  el.className = 'gal-wrap';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', $t('Галерея артов'));
  el.innerHTML = `<div class="gal-stage"></div>
    <div class="gal-ui">
      <div class="gal-top"><span class="gal-n"></span><button class="gal-x" type="button" aria-label="${$t('Закрыть')}">${ICON.close}</button></div>
      <button class="gal-nav prev" type="button" aria-label="${$t('Предыдущая')}"><i></i></button><button class="gal-nav next" type="button" aria-label="${$t('Следующая')}"><i></i></button>
      <div class="gal-cap"></div>
    </div>`;
  document.body.append(el);
  fx.sceneCover(true);
  tg?.BackButton?.show();
  const stage = el.querySelector('.gal-stage'), cap = el.querySelector('.gal-cap'), num = el.querySelector('.gal-n');
  const alts = new Map(); // выбранный здесь арт преображённой: id → второй ли
  let i = Math.max(0, Math.min(ids.length - 1, at)), busy = false;
  const two = (id) => { const c = S.CARDS[id], e = S.me.cards[id]; return !!(c.art2 && !firstArt() && e?.red); };
  const isAlt = (id) => (alts.has(id) ? alts.get(id) : altOn(S.CARDS[id], S.me.cards[id]));
  const artFor = (id) => (two(id) ? artOf(S.CARDS[id], isAlt(id)) : S.CARDS[id].art);
  const slide = (id) => {
    const c = S.CARDS[id], v = S.VERSES[c.verse], a = artFor(id);
    const media = a?.anim && !fx.lite ? `<video src="${a.anim}" ${a.img ? `poster="${a.img}"` : ''} autoplay muted loop playsinline></video>`
      : a?.img ? `<img src="${a.img}" alt="${esc(c.name)}" decoding="async">` : `<div class="ph" style="--vc:${v.color}"><span>${esc(initials(c.name))}</span></div>`;
    return `<div class="gal-slide">${media}</div>`;
  };
  const capHtml = (id) => {
    const c = S.CARDS[id], v = S.VERSES[c.verse], a2 = isAlt(id);
    return `<span class="gal-rar" style="--rc:var(--r-${c.rarity})">${esc(S.roster.rarity[c.rarity].label)}</span><b class="gal-name">${esc(c.name)}</b><small>${esc(v.name)}</small>
      ${two(id) ? `<div class="seg2 gal-arts"><button type="button" class="${a2 ? '' : 'on'}" data-gal-art="1">${$t('Арт 1')}</button><button type="button" class="${a2 ? 'on' : ''}" data-gal-art="2">${$t('Арт 2')}</button></div>` : ''}`;
  };
  const show = (dir = 0) => {
    const id = ids[i];
    num.textContent = `${i + 1} / ${ids.length}`;
    cap.innerHTML = capHtml(id);
    el.querySelector('.gal-nav.prev').disabled = i === 0;
    el.querySelector('.gal-nav.next').disabled = i === ids.length - 1;
    const old = stage.lastElementChild;
    stage.insertAdjacentHTML('beforeend', slide(id));
    const nw = stage.lastElementChild;
    if (old && dir && !fx.reduced) {
      busy = true;
      const oa = old.animate([{ transform: old.style.transform || 'none', opacity: 1 }, { transform: `translateX(${-dir * 45}%)`, opacity: 0 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
      const na = nw.animate([{ transform: `translateX(${dir * 45}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
      // кадры не рисуются (свёрнутое окно) — анимации стоят: через 0,45 с всё равно отпускаем, листание не зависает
      const fin = () => { if (!busy) return; busy = false; oa.cancel(); old.remove(); };
      na.finished.then(fin, fin);
      setTimeout(fin, 450);
    } else old?.remove();
    for (const k of [i - 1, i + 1]) { const a = ids[k] && artFor(ids[k]); if (a?.img) { const im = new Image(); im.src = a.img; } } // соседей — заранее
  };
  const go = (dir) => {
    if (busy) return;
    const cur = stage.lastElementChild;
    if (i + dir < 0 || i + dir >= ids.length) { // край — кадр пружинит обратно
      cur?.animate([{ transform: cur.style.transform || 'none' }, { transform: `translateX(${-dir * 16}px)` }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
      if (cur) cur.style.transform = '';
      return;
    }
    i += dir;
    haptic('light');
    show(dir);
  };
  const close = () => {
    if (!el.isConnected) return;
    S.galClose = null;
    document.removeEventListener('keydown', onKey);
    fx.sceneCover(false);
    syncBack();
    el.style.pointerEvents = 'none';
    const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' });
    const done = () => { if (!el.isConnected) return; a.cancel(); el.remove(); };
    a.finished.then(done, done);
    setTimeout(done, 400); // кадры не рисуются — не ждём анимацию
  };
  S.galClose = close;
  const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('gal-x')) close();
    else if (b.classList.contains('prev')) go(-1);
    else if (b.classList.contains('next')) go(1);
    else if (b.dataset.galArt) { alts.set(ids[i], b.dataset.galArt === '2'); show(0); haptic('soft'); }
  });
  // палец: кадр едет за ним; дотянул на 60 px — следующий; просто нажатие — спрятать или показать подписи
  let x0 = null, y0 = 0, dx = 0, moved = false;
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || busy) return; x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; });
  el.addEventListener('pointermove', (e) => {
    if (x0 === null) return;
    dx = e.clientX - x0;
    if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - y0)) moved = true;
    const cur = stage.lastElementChild;
    if (moved && cur) cur.style.transform = `translateX(${dx.toFixed(1)}px)`;
  });
  const up = () => {
    if (x0 === null) return;
    x0 = null;
    if (!moved) { el.classList.toggle('bare'); return; }
    if (Math.abs(dx) > 60) { go(dx < 0 ? 1 : -1); return; }
    const cur = stage.lastElementChild;
    if (cur) { cur.animate([{ transform: cur.style.transform || 'none' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); cur.style.transform = ''; }
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  show(0);
  haptic('light');
}

function closeSheet() {
  sheetUnderOff(); // страница видна до того, как окно начнёт уезжать
  keepNext = false; // и окно, ждавшее под нынешним (sheetKeep), уходит вместе с ним
  backing = null;
  S.pullBack = null;
  S.peBack = false;
  // клетка коллекции, из которой карта улетела в карточку (H.card), снова видна — при любом закрытии окна
  if (S.cardHome?.el) S.cardHome.el.style.visibility = '';
  S.cardHome = null;
  const was = !!$('#overlay').innerHTML;
  // окно с картами из набора закрыто — гарант и коллекция на странице круток обновляются
  const release = !!S.hold && !S.openingPack;
  const wrapEl = $('#overlay .sheet-wrap');
  if (wrapEl && !fx.reduced && !wrapEl.dataset.swiped) {
    const ghost = wrapEl.cloneNode(true);
    ghost.classList.add('sheet-ghost');
    ghost.removeAttribute('data-a');
    ghost.querySelectorAll('[data-a], video').forEach((x) => (x.tagName === 'VIDEO' ? x.remove() : x.removeAttribute('data-a')));
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    document.body.append(ghost);
    setTimeout(() => ghost.remove(), 260);
  }
  $('#overlay').innerHTML = '';
  S.sheetKey = '';
  syncBack();
  if (was) tut.emit('sheetClosed');
  tut.refresh();
  if (release) { S.hold = null; render(); }
  // ролик, который стоял в окне (путь наград: живой текущий остров), возвращается к той же картинке на странице
  if (was) fx.liveLoops();
  // метка «Путь» на арене: число выросло, пока страница была под окном, — подпрыгивает сейчас (не под боем)
  if (was && !S.battle) road.badgeShow();
}
function syncBack() {
  if (!tg?.BackButton) return;
  if ($('#overlay').innerHTML || S.battle) tg.BackButton.show(); else tg.BackButton.hide();
}
tg?.BackButton?.onClick(() => {
  if (wf.close()) return; // подсказка «за что» у титула или рамки (what-for.js)
  if (S.galClose) { S.galClose(); return; } // галерея артов — поверх окна карточки: «назад» закрывает сначала её
  if (S.wcBack?.()) return; // общий чат: сначала меню сообщения и правила, потом само окно
  if ($('#overlay').innerHTML) dismissSheet();
  else if (S.battle) closeBattle();
});

// ============================ БОЙ ============================
// Размытый остров под боем (bfx.softArt) — правилом #battle[data-soft="<остров>"]::before в своём <style>, по одному
// на остров за сеанс, а не CSS-переменной на #battle: переменная наследуется, и в момент, когда фон готов, браузер
// пересчитывал стили всего экрана боя (~400 элементов, ~23 мс при ×4 CPU). На том же острове фон теперь сразу.
const softRules = new Set();
function battleSoft(id) {
  if (softRules.has(id)) return;
  softRules.add(id);
  bfx.softArt(`/islands/${id}.webp?v=${fx.islandV(id)}`).then((u) => {
    if (!u) { softRules.delete(id); return; }
    let st = document.getElementById('battle-soft');
    if (!st) { st = document.createElement('style'); st.id = 'battle-soft'; document.head.append(st); }
    st.sheet.insertRule(`#battle[data-soft="${id}"]::before { background-image: url("${u}"); }`, st.sheet.cssRules.length);
  });
}
// Сцена боя острова (10.11.2026, «на каждом острове свой подиум для файтов»): вместо размытого острова — своя арена
// (public/battle/<id>.webp: песок у храма в оазисе, лёд дворца, крыша ночного города…), карты стоят на подиуме из того же
// места (<id>-base.webp — песчаный холм, сугроб, облако) — правила #battle[data-stage] в battle.css; на каждый ход сцена
// отзывается лёгким эффектом с задника (battle-fx.js: stageTurn). Пока картинка грузится — прежний размытый остров.
// Арена босса (15.11.2026, хозяин игры: «давай теперь каждому боссу сделаем свой фон для сражения с ним в нашем стиле,
// опять же не иишно, с отсылкой на босса»): в Испытании бой идёт не на арене острова, а на арене босса — battle/boss-<id>.webp.
// Это не место с его заставки (первая попытка так и вышла: «он рисует такие же, как и обложки фоны боссов»), а другое
// узнаваемое место боя из его аниме: Колизей Корриды, квартал Утиха, холм Сокёку, перекрёсток Сибуи, Асакуса Тайсё,
// Сигансина, храм Инари, ринг Super Fight, тронный зал Альвареса. Подиумы boss-<id>-base.webp, живой ролик boss-<id>.mp4
// (fx.js: BOSS_STAGES). Грузится заранее, когда открыт лист Испытаний. Фон звука — ближайший из островных (BOSS_AMB: ночные
// сверчки и колокол храма — у Утиха, Асакусы, Инари и храма Сукуны, ветер — у колизея, холма и площади, высокий ветер и арфа
// небесного — у Луны Гароу, арфа дворца — у тронного зала и Золотой палаты Тартальи). Как рисовали — tools/prompts/boss-arenas.md.
const BOSS_AMB = { doflamingo: 'oasis', itachi: 'sakura', aizen: 'sky', sukuna: 'sakura', muzan: 'sakura', eren: 'oasis', aki: 'sakura', garou: 'sky', zeref: 'olympus', tartaglia: 'olympus' };
// Корона босса дня (над картой в листе Испытаний и в полосе босса в бою) — картинка в рисовке островов, Nano Banana Pro
// (16.11.2026, хозяин игры: «корону у босса тоже»; до этого — плоский значок ICON.crown). С плитки Испытаний на арене её убрали:
// «можешь отсюда убрать фулл корону». Размеры — skin.css, «корона босса».
const BOSS_CROWN = '<img src="/visuals/bosses/crown.webp?v=1" alt="" width="128" height="97" decoding="async">';
// арены Бездны (04.12.2026): бой с отрядом зала идёт не на острове игрока, а у самой Бездны — I–II на краю провала острова,
// III–IV на площадке внутри провала (abyss.js; у злодея зала — его собственная арена, как в Испытаниях)
const ABYSS_STAGES = ['abyss-isle', 'abyss-pit'];
const STAGES = new Set(['rookie', 'beach', 'sakura', 'neon', 'oasis', 'ice', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne', 'raid', ...(fx.BOSS_STAGES || []), ...ABYSS_STAGES]);
const bossStageOf = (id) => (id && STAGES.has('boss-' + id) ? 'boss-' + id : null);
const stageLoaded = new Set(), stageLoading = new Map();
// версии [арена, подиум] не по умолчанию — те же, что в стилях (test/arenas-9-13.test.js сверяет все арены): острова 9–13
// нарисованы заново 26.11.2026 (блок ARENA27 в battle.css); у подиума Острова новичков в battle.css ?v=2 с 20.11.2026, а
// заранее грузился ?v=1 — в первом бою новичка подиумы появлялись позже
const STAGE_V = { raid: [1, 2], rookie: [2, 2], inferno: [5, 3], atlantis: [4, 4], dragon: [5, 3], mirror: [5, 3], throne: [6, 4], 'abyss-isle': [1, 1], 'abyss-pit': [2, 1] };
// картинки сцены (фон и подиум) — один раз; app.js зовёт заранее, когда открыта арена, чтобы в первом бою на острове
// не мелькал размытый остров, пока они грузятся
function stageLoad(id) {
  if (!STAGES.has(id)) return Promise.resolve();
  if (!stageLoading.has(id)) {
    const one = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = ok; im.onerror = no; im.src = src; });
    const v = id.startsWith('boss-') ? [4, 4] : STAGE_V[id] || [2, 1]; // те же адреса, что в battle.css: арены боссов — свой счёт версий
    stageLoading.set(id, Promise.all([`/battle/${id}.webp?v=${v[0]}`, `/battle/${id}-base.webp?v=${v[1]}`].map(one))
      .then(() => { stageLoaded.add(id); }, () => { stageLoading.delete(id); }));
  }
  return stageLoading.get(id);
}
function battleStage(root, id) {
  root.dataset.want = id; // какую сцену ждём: арена босса не совпадает с размытым островом под ней (data-soft)
  if (!STAGES.has(id)) { delete root.dataset.stage; return; }
  if (stageLoaded.has(id)) { root.dataset.stage = id; stageLive(root, id); return; }
  delete root.dataset.stage;
  stageLoad(id).then(() => { if (stageLoaded.has(id) && root.isConnected && root.dataset.want === id) { root.dataset.stage = id; stageLive(root, id); } });
}
// живая арена: ролик-петля поверх картинки сцены (fx.js: stageLoop) — не сразу, сначала сам бой
function stageLive(root, id) {
  setTimeout(() => { if (root.isConnected && root.dataset.stage === id) fx.stageLoop?.(root, id); }, 1200);
}
function battleRoot() {
  let el = $('#battle');
  if (!el) {
    el = document.createElement('div');
    el.id = 'battle';
    el.innerHTML = '<div class="b-scene" aria-hidden="true"></div><div class="b-host"></div><div class="bfx" aria-hidden="true"></div><div class="b-emo"></div>';
    document.body.append(el);
    bfx.attach(el);
  }
  return el;
}

function closeBattle() {
  snd.mood('calm');
  snd.ambience(null);
  S.battle = null; S.shadow = null; S.sel = null; S.mode = null;
  S.autoBattle = false; S.animating = false; S.caption = ''; S.giveUp = false;
  fx.setBackdrop({ battle: false });
  fx.holdBackdrop?.(false);
  fx.stageLoop?.(); // ролик арены — прочь вместе с боем: он держит декодер
  $('#battle')?.remove();
  clearInterval(S.timer);
  clearInterval(S.pvpT);
  syncBack();
  pvDrop(); // в бою #app был display: none — у страниц, собранных заранее, анимации стилей начались бы заново (pvStow потерян): соберутся заново
  render();
}

async function openBattle(data, intro = false) {
  pvFinish();
  snd.mood('battle'); // в бою — своя петля, чуть живее спокойной (sound.js)
  if (intro || !S.battle) { S.dmgBy = {}; S.healBy = {}; S.blockBy = {}; } // вклад бойцов — для «Звезды боя» в итоге
  S.battle = data;
  if (S.emo?.id !== data.id) { S.emo = { id: data.id, seen: 0, at: 0 }; emoLayer()?.replaceChildren(); }
  emoIncoming(data.emo, true); // что соперник слал до этого — уже прошло
  const scene = fx.islandScene(S.me.island?.index ?? 0);
  // злодей Испытания или зала Бездны (data.abyss.boss): его арена, звук и заставка
  const bossId = data.trial && S.CARDS[data.trial.queen]?.boss ? data.trial.queen : data.abyss?.boss && S.CARDS[data.abyss.boss]?.boss ? data.abyss.boss : null, bStage = bossStageOf(bossId);
  // отряд зала Бездны — арена Бездны его этажа: I–II — край провала острова (волны), III–IV — площадка в провале (гул глубины)
  // рейд — своя арена: ледяной колизей с троном (15.12.2026, хозяин игры: «давай в банане нарисуем новую нормальную арену не иишную»; Nano Banana 3, battle/raid.webp); звук — Ледяного дворца
  const abStage = data.abyss && !bStage ? ABYSS_STAGES[data.abyss.f >= 2 ? 1 : 0] : data.trial?.raid ? 'raid' : null;
  snd.ambience(bStage ? BOSS_AMB[bossId] || scene.id : (abStage === 'raid' ? 'ice' : abStage) || scene.id); // тихий фон острова под музыкой боя (sound.js); в Бездне — свой у каждой её арены
  setTimeout(() => snd.emoteVoicesLoad([...new Set(EMO_ALL.map(emoVoice))]), 1500); // голоса эмоций (и наборов) — заранее, после загрузки боя
  setTimeout(() => emoAnimLoad(EMO_IDS), 4000); // живые стикеры — тоже заранее
  const root = battleRoot();
  root.style.setProperty('--battle-art', `url("/islands/${scene.id}.webp?v=${fx.islandV(scene.id)}")`);
  root.dataset.soft = scene.id; // размытый остров под боем — правило battleSoft (пока не готова сцена острова)
  battleStage(root, bStage || abStage || scene.id); // в Испытании — арена босса, в Бездне — арена Бездны
  root.classList.remove('won', 'lost', 'finale');
  const sceneEl = root.querySelector('.b-scene');
  if (sceneEl.dataset.scene !== scene.id) {
    sceneEl.dataset.scene = scene.id;
    sceneEl.style.setProperty('--scene-light', scene.light);
    // живой фон острова: лучи, туман, частицы и свет хода; дорогие свойства (размытие, наложение) сняты в battle.css
    sceneEl.innerHTML = `<div class="isl-rays"></div><div class="isl-fog"></div><div class="island-motes">${motes(18)}</div><i class="b-glow a"><b></b></i><i class="b-glow b"><b></b></i>`;
    battleSoft(scene.id);
  }
  fx.setBackdrop({ battle: true });
  fx.holdBackdrop?.(true);
  S.hpSeen = new Map(); S.energySeen = undefined; S.trSeen = new Set();
  // арт крупно для вставок навыков Mythic / Legendary — заранее, чтобы в бою не догружался
  if (intro) fx.warmImages(['A', 'B'].flatMap((s) => (data.before || data.state).sides[s].units).map((x) => S.CARDS[x.id])
    .filter((c) => c && (c.rarity === 'mythic' || c.rarity === 'legendary')).map((c) => artSrc(c, true)));
  let bossShow = null; // заставка босса: обещание — исполнится, когда его карта села на подиум (нажатие уводит в бой раньше)
  let vsDone = null; // общая «vs»: обещание — исполнится, когда капитаны сели на подиум (нажатие уводит в бой раньше)
  // картинки каноничных приёмов Mythic — заранее и только тех героинь, у кого приём в этом бою работает (battle-own.js)
  abx.ownWarm(['A', 'B'].flatMap((s) => (data.before || data.state).sides[s].units));
  if (intro) {
    const st0 = data.before || data.state;
    const cap = (side) => { const u = st0.sides[side].units.find((x) => x.captain) || st0.sides[side].units[0]; return u ? cardHtml(u.id, { unit: u, noVerse: true }) : ''; };
    const o = data.opp || {};
    const capId = (side) => (st0.sides[side].units.find((x) => x.captain) || st0.sides[side].units[0])?.id;
    const tName = (k) => (k && S.roster.titles?.[k]) || '';
    const myPw = o.myPower ?? S.me.power ?? 0;
    // серия побед (второй разбор «vs» 16.11.2026, п. 9) — только на арене, где она и считается (arena.js, finishBattle)
    const arena = !o.tutorial && !data.trial && (o.kind === 'player' || o.kind === 'bot');
    const streak = arena ? S.me.stats?.streak || 0 : 0;
    // переход в бой (16.11.2026, «плавный переход на остров с боем»; после заставки босса — «как в арене»): карта с заставки
    // садится на место своего бойца на подиуме; пока она летит, арена наезжает навстречу, панели выезжают, остальные бойцы
    // встают на подиумы (skin.css, #battle.b-arrive). landOn — карта бойца в бою (null — его нет на подиуме: карта уходит
    // вместе с заставкой); arrive — бой «приезжает», бойцы lands (на них садятся карты) стоят
    const capOf = (side) => (st) => st.sides[side].units.find((x) => x.captain);
    const bossOf = (st) => st.sides.B.units[st.trial?.queen ?? 0];
    const landOn = (side, pick) => {
      const st = S.shadow || st0, u = pick(st);
      return u && st.sides[side].field.includes(u.i) ? unitEl(side, u.i)?.querySelector('.card') || null : null;
    };
    const arrive = (lands) => {
      const r = $('#battle'); if (!r || S.battle !== data) return;
      const st = S.shadow || st0;
      for (const [side, pick] of lands) { const u = pick(st); if (u) unitEl(side, u.i)?.classList.add('lands'); }
      r.classList.add('b-arrive');
      setTimeout(() => { r.classList.remove('b-arrive'); r.querySelectorAll('.unit.lands').forEach((x) => x.classList.remove('lands')); }, 1300);
    };
    // Испытание: вместо общей «vs» — заставка босса (его владения, карта, приём и правило дня); нет её — общая
    // Бездна: у злодея зала — та же заставка, вместо ступени — этаж и зал, вместо правила дня — печать этажа
    const boss = bossId ? S.CARDS[bossId] : null, TQ = data.trial || data.abyss;
    const bossU = boss && bossOf(st0);
    bossShow = bossU ? fx.bossIntro?.({ id: boss.id, name: esc(boss.name), card: cardHtml(boss.id, { unit: bossU, noVerse: true, big: true }),
      step: data.abyss ? abyss.subtitle(data) : data.trial.raid ? $t('Рейд · босс недели') : `${$t('Испытание {0}', STEP_R[(data.trial.step || 1) - 1])}`, move: esc(TQ.move?.name || ''), moveText: esc(TQ.move?.text || ''),
      rule: esc((data.trial ? data.trial.rule : data.abyss.seal)?.text || ''),
      land: () => landOn('B', bossOf), onOut: (flew) => arrive(flew ? [['B', bossOf]] : []) }) : null;
    // разбор «vs» 16.11.2026: полный арт капитана (крупная карта на широком экране), его редкость (свечение), силы числом
    // (полоска перевеса у медальона), кубки на плашках (у Наставницы в обучении — нет)
    const capArt = (side) => { const u = st0.sides[side].units.find((x) => x.captain) || st0.sides[side].units[0], c = u && S.CARDS[u.id];
      return c ? ((u.alt !== undefined ? artOf(c, u.alt) : c.art)?.img || '') : ''; };
    if (!bossShow) vsDone = fx.vsIntro(esc(data.duo ? data.duo.mates.map((p) => p.nick).join(' & ') : S.me.nick), esc(o.name || $t('Соперник')), { meCard: cap('A'), oppCard: cap('B'),
      meArt: capArt('A'), oppArt: capArt('B'), meRarity: S.CARDS[capId('A')]?.rarity || '', oppRarity: S.CARDS[capId('B')]?.rarity || '',
      mePowerN: myPw, oppPowerN: o.power || 0,
      chip: o.tutorial ? '' : vsThemeChip(st0.theme, st0.sides.A.units.map((u) => u.id)),
      meStreak: streak, streakHot: streak >= (S.roster.trophies?.streakFrom || 3),
      meTro: o.tutorial ? '' : fmt(S.me.trophies || 0), oppTro: o.tutorial || o.trophies == null ? '' : fmt(o.trophies),
      // ава как в профиле: фото из Telegram, если оно включено, иначе карта-аватар. У живого соперника — его фото
      // (сервер шлёт opp.photo, если тот его не скрыл), не загрузилось или фото нет — капитан его команды, как раньше
      meAva: playerAva(myAva()), oppAva: capId('B') ? playerAva({ id: o.photo ? o.id : null, photo: o.photo, avatar: capId('B'),
        avatarAlt: (st0.sides.B.units.find((x) => x.captain) || st0.sides.B.units[0])?.alt }) : '',
      meTitle: esc(S.me.profile.titleName || ''), oppTitle: esc(tName(o.title)),
      meChamp: !!S.me.champ && !data.duo, oppChamp: !!o.champ, // «#1 сезона» — рядом с титулом на плашке игрока
      mePower: fmt(o.myPower ?? S.me.power ?? 0), oppPower: o.power ? fmt(o.power) : '',
      // подзаголовок под «Поединок красоты»: где идёт бой (разбор экрана: «Арена · подготовка к бою»)
      sub: $t('{0} · подготовка к бою', o.tutorial ? $t('Тренировка') : data.abyss ? $t('Бездна') : o.kind === 'friend' ? $t('Дружеский бой') : o.kind === 'duel' ? $t('Живой бой')
        : esc(S.me.island?.name || $t('Арена'))),
      cheer: o.tutorial ? '' : vsCheer(myPw, o.power),
      // переход в бой: карты обоих капитанов садятся на свои подиумы (landOn, arrive — выше)
      land: (side) => landOn(side, capOf(side)), onOut: () => arrive([['A', capOf('A')], ['B', capOf('B')]]) });
  }
  S.sel = null; S.mode = null; S.autoSent = false; S.autoBattle = false; S.caption = '';
  S.shadow = structuredClone(data.before || data.state);
  renderBattle();
  syncBack();
  clearInterval(S.timer);
  S.timer = setInterval(() => tickTimer(true), 450);
  if (data.watch) startWatch(); else if (data.pvp) startPvp(); else clearInterval(S.pvpT); // зритель — свой опрос // живой бой: ходы соперника — опросом
  tut.emit('battleOpened');
  // аура капитана — когда заставка «vs» уходит, до первых событий боя (в обучении не показываем)
  if (intro && !data.opp?.tutorial) {
    // аура — когда карты капитанов сели на подиум (VS_LAND после начала ухода заставки)
    if (bossShow) await bossShow; else await (vsDone || new Promise((r) => setTimeout(r, fx.reduced ? 0 : (fx.VS_OUT ?? 1850) + (fx.VS_LAND ?? 0) + 80)));
    const ms = playAuras(data.before || data.state);
    if (ms) await new Promise((r) => setTimeout(r, ms - 300));
    // пока шла заставка, бой закрыли («Назад» Telegram) или открыли другой — ходы этого уже не проигрывать: раньше
    // playEvents шёл с S.shadow = null и падал «Cannot set properties of null (setting 'turn')» (13.11.2026)
    if (S.battle !== data) return;
    // Игрок уже сходил, не дожидаясь конца ауры: при своём первом ходе кнопки доступны сразу, как ушла заставка.
    // Первые события боя (смена хода «Твой ход») тогда уже не нужны — его ход проигрывается. Раньше они запускали
    // второй проигрыватель поверх первого, и тот в конце возвращал на экран начальное состояние боя: до конца первого
    // раунда шли удары и уходы с подиума, а Харизма и состав не менялись (15.11.2026, жалоба игрока; чаще на первом
    // острове — там игрок почти всегда ходит первым, а «Автоход» жмут сразу). То же — в живом бою, когда ход соперника
    // пришёл опросом раньше, чем кончилась заставка.
    if (S.animating) return;
  }
  // первый ход твой — время хода с конца заставки и аур (п. 1, см. turnFromNow)
  if (intro && !data.events?.length) turnFromNow(data);
  if (data.events?.length && !(await playEvents(data.events, data))) return;
  if (data.result) showResult(data.result);
}
// Время своего хода — с момента, когда твой ход на экране начался, а не с ответа сервера (третий разбор боя 16.11.2026,
// п. 1): сервер ставит turnStartedAt, когда доиграл ход бота, а клиент ещё несколько секунд показывает его удары и навыки —
// они съедали до трети из BATTLE.turnSeconds. Сервер ждёт ещё serverGraceSeconds сверх хода (catchUpSolo) — запаса хватает.
// В живом бою таймер на сервере строгий (duel.js) — там как было
function turnFromNow(b) {
  const st = b?.state;
  if (!b || b.pvp || st?.status !== 'active' || st.active !== 'A') return;
  b.turnStartedAt = Math.max(b.turnStartedAt || 0, now());
}

// Аура капитана (Epic и выше): какие тянки на подиуме она усиливает — как в server/game/battle.js (buildUnits)
function playAuras(st) {
  if (!st || fx.reduced || $('#battle') == null) return 0;
  let ms = 0;
  for (const side of ['A', 'B']) {
    const sd = st.sides?.[side];
    const cap = sd?.units.find((u) => u.captain);
    const au = cap && S.roster.auras?.[cap.rarity];
    if (!au || !sd.field.includes(cap.i)) continue;
    const capEl = unitEl(side, cap.i);
    if (!capEl) continue;
    const allies = sd.field.filter((i) => i !== null && i !== undefined && i !== cap.i)
      .map((i) => sd.units[i]).filter((u) => u && (au.scope === 'team' || u.style === cap.style)).map((u) => unitEl(side, u.i));
    const short = `+${Math.round(au.pct * 100)}% ${au.stat === 'all' ? $t('ко всему') : $t('Шарма')}`;
    ms = Math.max(ms, bfx.aura(capEl, allies, { text: side === 'A' ? $t('Аура капитана') : $t('Аура соперницы'), short }));
  }
  return ms;
}

const skillOf = (u) => S.roster.skills[u.role];
// Навык роли, которому не нужно выбирать цель: Икона — на себя ({}), Муза, когда на подиуме она одна, — на себя же
// ({ target }); иначе null — цель выбирает игрок
const skillAuto = (st, me) => {
  if (me.role === 'icon') return {};
  if (me.role !== 'muse') return null;
  const al = st.sides.A.field.filter((i) => i !== null && st.sides.A.units[i].alive);
  return al.length === 1 ? { target: al[0] } : null;
};
// Цена навыка: правило Испытания «Твои навыки дороже на 1 Вдохновение» (как skillCost на сервере)
const skillCostOf = (u, side = 'A') => S.roster.skills[u.role].cost + ((S.battle?.trial?.rule || S.battle?.abyss?.seal)?.kind === 'skillCost' && side === 'A' ? 1 : 0); // в Бездне — печать этажа

// ---- Способности карт — вторая и третья ячейки (17.11.2026; сервер — game/abilities.js, набор — roster.abilities:
// levels — с каких уровней карты, islands — с каких островов, of — у какой роли и редкости какие, list — сами
// способности, from — «с Сакуры», «с Небесного»). У бойца в бою: ab — открытые способности (0–2), acd — их
// перезарядка, once — что уже потрачено. Старый сервер (нет roster.abilities) и бой, начатый до способностей
// (у бойцов нет ab), — прежний ряд из трёх кнопок действий.
const AB = () => S.roster.abilities;
const abOf = (id) => AB()?.list?.[id];
const abOn = (st) => !!(AB() && Array.isArray(st?.sides?.A?.units?.[0]?.ab));
const abCostOf = (id, side = 'A') => (abOf(id)?.cost || 0) + ((S.battle?.trial?.rule || S.battle?.abyss?.seal)?.kind === 'skillCost' && side === 'A' ? 1 : 0);
const abMode = (m) => (m === 'ab0' ? 0 : m === 'ab1' ? 1 : -1);
// не ходит, но заменить можно: Смущение и сон (похищенной на подиуме нет вовсе — u.away)
const idle = (u) => !!(u.emb || u.sleep);
// состояния бойца от способностей — снимаются уходом в запас и падением (как clearStatus на сервере)
const ST_KEYS = ['regen', 'poison', 'sleep', 'away', 'blind', 'mark', 'thorns', 'ovation', 'ovationLeft', 'reflect', 'guard', 'starhour', 'shieldHold', 'dome', 'riptide'];
const clearSt = (u) => { for (const k of ST_KEYS) delete u[k]; };
const ICON_LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V8a5 5 0 0 1 10 0v2h1.2c.7 0 1.3.6 1.3 1.3v8.4c0 .7-.6 1.3-1.3 1.3H5.8c-.7 0-1.3-.6-1.3-1.3v-8.4c0-.7.6-1.3 1.3-1.3zm2.2 0h5.6V8a2.8 2.8 0 0 0-5.6 0z"/></svg>';
const pipsHtml = (n) => '<i class="ux-pip"></i>'.repeat(Math.max(0, n));
// значки состояний на карте в бою: яд, регенерация, страж, метеор (остальное видно по следу на карте — traceHtml)
const ST_ICONS = {
  poison: '<svg viewBox="0 0 24 24"><path d="M12 2.5c3.6 4.700 6.5 8.200 6.5 12a6.5 6.5 0 0 1-13 0c0-3.800 2.900-7.300 6.5-12z"/></svg>',
  regen: '<svg viewBox="0 0 24 24"><path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z"/></svg>',
  guard: '<svg viewBox="0 0 24 24"><path d="M12 1.800l8.500 3v6.700c0 5-3.400 9-8.500 10.700-5.100-1.700-8.500-5.700-8.500-10.700V4.800z"/></svg>',
  meteor: '<svg viewBox="0 0 24 24"><path d="M21.5 2.5L13 7.300l2.2.6-4.900 2.300 2 .7A5.6 5.6 0 1 1 7 16.200l.2-2.900-2 2.100.3-4.300-2 1.900C4.600 8 10.800 3.6 21.5 2.5z"/></svg>',
};
// что показать значком у бойца: [вид, число] — число у того, что кончается (ходы яда и регенерации). У мишени,
// ослепления, оваций, отражения и «Звёздного часа» значка нет: их видно по следу на карте, счётчик — на самом следе
function stChips(st, side, u) {
  const out = [];
  if (!u.alive) return out;
  if (u.poison > 0) out.push(['poison', u.poison]);
  if (TR_HAS.meteor(st, side, u)) out.push(['meteor']);
  if (u.regen > 0) out.push(['regen', u.regen]);
  if (u.guard) out.push(['guard']);
  return out;
}
// След способности на карте (battle-abilities.js TRACE и TRACE_IN; docs/sposobnosti-animacii.md, раздел 4): неподвижный
// рисунок, пока состояние действует. Поверх карты (слой .ux-trs) — шипы, силуэт похищенной, наклейка-мишень, звёздочки
// оваций, стекло отражения, кайма «Звёздного часа», круг метеора, грани купола; внутри карты, под звёздами и именем
// (слой .ux-tri: его ставит cardHtml через under), — яд, росток регенерации, вуаль сна и блик ослепления: имя тянки
// остаётся читаемым. ux-new — след только что появился и один раз проявляется; при следующей перерисовке разметка уже
// без него. Если след на место поставила сама анимация способности (abx.DRAWS), проявлять его не нужно: trKnown
// отмечает его уже виденным. Счётчик (ходы похищения и мишени, удары отражения, звёздочки оваций) рисует сам след.
const TR_KINDS = ['thorns', 'away', 'mark', 'ovation', 'reflect', 'starhour', 'meteor', 'dome'], TR_IN = ['poison', 'regen', 'sleep', 'blind'];
// след, который виден не по одному полю бойца: метеор метит место на подиуме, овации — пока осталось, что дать
const TR_HAS = {
  meteor: (st, side, u) => !!st.meteors?.some((m) => m.s !== side && st.sides[side].field[m.slot] === u.i),
  ovation: (st, side, u) => u.ovation > 0 && u.ovationLeft > 0,
};
const trKey = (side, u, k) => `${side}${u.i}${k}`;
const trKnown = (side, u, k) => (S.trSeen ||= new Set()).add(trKey(side, u, k));
function traceHtml(st, side, u, inner = false) {
  const seen = (S.trSeen ||= new Set());
  let out = '';
  for (const k of inner ? TR_IN : TR_KINDS) {
    const key = trKey(side, u, k);
    if (!u.alive || !(TR_HAS[k] ? TR_HAS[k](st, side, u) : u[k])) { seen.delete(key); continue; }
    const fresh = !seen.has(key);
    seen.add(key);
    const T = (inner ? abx.TRACE_IN : abx.TRACE)[k];
    out += `<i class="ux-tr ${k}${fresh ? ' ux-new' : ''}">${typeof T === 'function' ? T(u) : T}</i>`;
  }
  return out;
}
const stHtml = (st, side, u) => stChips(st, side, u).map(([k, n]) => `<i class="ux-sc ${k}">${ST_ICONS[k]}${n > 0 ? `<b>${n}</b>` : ''}</i>`).join('');
// Испытание: полоса Харизмы босса, через сколько его приём и правило боя
function queenBarHtml(st) {
  const T = st.trial;
  if (!T) return '';
  const q = st.sides.B.units[T.queen];
  const pct = Math.max(0, q.hp / q.maxHp);
  const left = T.move.every - (T.qTurns % T.move.every);
  const his = S.CARDS[q.id]?.boss ? $t('его') : $t('её');
  // Бездна, «Стражи» (05.12.2026): пока стоит хоть один страж и нет Ярости, злодей только бьёт — до приёма отсчёта нет
  const calm = abyss.calm(st);
  const when = calm ? $t('после стражей') : left === 1 ? `${$t('в {0} ход', his)}` : `${$t('через {0}', left)}`;
  const full = calm ? $t('пока стоит хоть один страж, злодей только бьёт') : left === 1 ? `${$t('в {0} следующий ход', his)}` : `${$t('через {0} {1}', left, pl(left, `${$t('{0} ход', his)}`, `${$t('{0} хода', his)}`, `${$t('{0} ходов', his)}`))}`;
  // одной строкой: на низком экране (375×560) кнопки внизу должны помещаться; правило — в подзаголовке шапки
  return `<i class="q-cr">${BOSS_CROWN}</i><b>${esc(q.name)}</b><span class="q-hp"><i style="width:${(pct * 100).toFixed(1)}%"></i></span><em>${fmt(q.hp)}</em>
    <span class="q-move" title="${esc(T.move.name)} — ${full}">${esc(T.move.name)} · ${q.alive ? when : $t('всё')}</span>`;
}

// Отметки боя с боссом: морок Айзена, стиль, к которому привык Гароу, метка «Отлива» Тартальи и бонус тянкам из верса босса
function bossBadges(st, side, u) {
  const T = st.trial;
  if (!T || !u.alive) return '';
  if (u.queen) {
    return (u.mirage ? $t('<span class="q-mir">морок</span>') : '')
      + (u.resist ? `<span class="q-res">${ICON.style[u.resist]}−${Math.round((T.move?.cut || 0) * 100)}%</span>` : '');
  }
  return (side === 'A' && u.riptide ? $t('<span class="q-rip">отлив</span>') : '')
    + (side === 'A' && T.verse && T.verseBonus && u.verse === T.verse ? `<span class="q-vb">+${Math.round(T.verseBonus * 100)}%</span>` : '');
}

// Бой 2 на 2 (дружеский бой гильдии, docs/gildii.md §6; сервер — battle.js, duel.js). У боя b.duo = { seat, mates, foes }:
// моё место в своей стороне (0 или 1), напарники и соперники по местам. В состоянии st.duo — Вдохновение каждого (en),
// кто нажал «Готово» (ready) и кто вышел из боя (out), по сторонам и местам. Карта помнит место хозяина — u.o: хожу
// только своими, плачу своим Вдохновением; ход стороны общий и кончается, когда готовы оба.
const isDuo = (st) => !!(st?.duo && S.battle?.duo);
const duoSeat = () => S.battle?.duo?.seat ?? 0;
const myUnit = (st, u) => !isDuo(st) || (u.o || 0) === duoSeat();
const myEnergy = (st) => (isDuo(st) ? st.duo.en.A[duoSeat()] : st.energy.A);
// свой ход сделан («Готово» нажато — ждём напарника) или я вышел из боя
const duoDone = (st) => isDuo(st) && (st.duo.ready.A[duoSeat()] || st.duo.out.A[duoSeat()]);
const duoMaxE = () => S.roster.duo?.maxEnergy ?? 4;
// «Две половины» (17.11.2026, skin.css — «бой 2 на 2»): у каждого игрока своя половина стороны — пара на подиуме,
// плашка с ником и запасная. Своя половина — всегда слева: у второго игрока пары сервер считает её второй (место 1),
// на экране половины его стороны меняются местами — подиум, плашки с запасными и «стойки» (у соперников — как есть).
const duoOrder = (side) => (side === 'A' && duoSeat() === 1 ? [1, 0] : [0, 1]);
// подиум стороны в том порядке, в каком половины стоят на экране (в state.field пары идут по местам игроков)
const duoField = (st, side) => { const f = st.sides[side].field, n = f.length / 2; return duoOrder(side).flatMap((o) => f.slice(o * n, o * n + n)); };
// чья половина: моя, напарника или соперника — по ней цвет плашки, «стойки» и полос Харизмы
const duoWho = (side, o) => (side === 'B' ? 'foe' : o === duoSeat() ? 'me' : 'mate');
// «стойки» половин: кромка в цвете хозяина пары и свет на полу; вторая по счёту на экране — правая (.r)
const duoBaysHtml = (side) => duoOrder(side).map((o, k) => `<i class="ux-duo-bay ${duoWho(side, o)}${k ? ' r' : ''}" aria-hidden="true"></i>`).join('');
// плашка игрока у его пары карт: ник, у напарника — его Вдохновение; нажал «Готово» или вышел из боя (за него ходит
// ИИ) — вместо Вдохновения отметка: на плашке место для одного. «Готов» — галочкой, не словом: слово не помещалось
// рядом с «ты» между кнопкой эмоций и запасной на экране 390 px («т… готов») и съедало ники
const ICON_READY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function duoTagHtml(st, side, o) {
  const b = S.battle, p = (side === 'A' ? b.duo.mates : b.duo.foes)[o] || {}, who = duoWho(side, o);
  const out = st.duo.out[side][o], ready = !out && st.status === 'active' && st.active === side && st.duo.ready[side][o];
  const en = st.duo.en.A[o];
  const mark = out ? `<em class="out">${$t('ИИ')}</em>` : ready ? `<em class="ok" role="img" aria-label="${$t('готов')}">${ICON_READY}</em>`
    : who === 'mate' ? `<i class="ux-duo-en" aria-label="${$t('Вдохновение {0}', en)}">${Array.from({ length: Math.max(duoMaxE(), en) }, (_, k) => `<span class="${k < en ? 'on' : ''}"></span>`).join('')}</i>` : '';
  return `<span class="ux-duo-tag ${who}"><b>${who === 'me' ? $t('ты') : esc(p.nick || '')}</b>${mark}</span>`;
}
// ряд у подиума стороны: у каждого игрока — плашка и его карта в запасе
function duoRowHtml(st, side) {
  const sd = st.sides[side];
  return duoOrder(side).map((o) => `<div class="ux-duo-half"><span class="ux-duo-tagw" data-s="${side}" data-o="${o}">${duoTagHtml(st, side, o)}</span>${sd.reserve.filter((i) => (sd.units[i].o || 0) === o).map((i) => miniHtml(st, side, i)).join('')}</div>`).join('');
}

// соперницы на подиуме, которых можно достать (похищенной — «Похищение» — на подиуме нет)
const presentFoes = (st) => st.sides.B.field.filter((i) => i !== null).map((i) => st.sides.B.units[i]).filter((u) => u.alive && !u.away);
function enemyTargetsOf(st) {
  const list = presentFoes(st);
  const t = list.filter((u) => u.taunt);
  return t.length ? t : list;
}

// Прогноз удара (hit-preview.js): как на сервере — стиль, «Мишень», накал, злодей, Луна и «Узы верса» Бездны, морок,
// «Ослепление», отражение, барьер и щит; без «Ослепительно» и разброса. o — { power, hits, pierce, breakGuard, execute }
const hitPredict = (st, att, def, o) => hitPreview(st, att, def, o, { styles: S.roster.styles, battle: S.roster.battle, mark: abOf('mark')?.mult || 1 });
// чем бьёт выбранная тянка в нынешнем режиме (S.mode): обычный удар, навык Звезды и Бунтарки, способность с ударом —
// параметры для hitPredict или null (у этого действия прогноза нет)
const hitOpts = (me) => hitOptions(S.mode, me, { battle: S.roster.battle, skills: S.roster.skills, abilities: AB()?.list });

// Кого можно выбрать целью способности: { side, list } — как на сервере (abilities.js useAbility и abilityBlock);
// null — цель не нужна (себе, всем или никому)
function abTargets(st, me, id) {
  const A = abOf(id), mine = st.sides.A, foes = st.sides.B;
  const onField = (S2) => S2.field.filter((i) => i !== null).map((i) => S2.units[i]).filter((u) => u.alive);
  const byHurt = (a, b) => a.hp / a.maxHp - b.hp / b.maxHp;
  switch (A?.target) {
    case 'enemy': {
      let l = enemyTargetsOf(st);
      const two = presentFoes(st).length >= 2;
      if (id === 'kick') l = l.filter((t) => !t.queen && !(st.abyss && st.abyss.lead === t.i) && foes.reserve.some((i) => foes.units[i].alive && (!st.duo || (foes.units[i].o || 0) === (t.o || 0))));
      if (id === 'kidnap') l = two ? l.filter((t) => !t.queen) : [];
      if (id === 'discord' || id === 'frame') l = two ? l : [];
      if (id === 'lifeswap') { const a = onField(mine).sort(byHurt)[0]; l = a ? l.filter((t) => !t.queen && !(t.barrier > 0) && a.hp / a.maxHp < t.hp / t.maxHp) : []; }
      return { side: 'B', list: l };
    }
    case 'enemyAny': return { side: 'B', list: presentFoes(st) };
    case 'enemyAll': return { side: 'B', list: foes.units.filter((u) => u.alive && !u.away) };
    case 'ally': return { side: 'A', list: onField(mine) };
    case 'allyOther': return { side: 'A', list: onField(mine).filter((u) => u !== me && (id !== 'encore' || u.last)) };
    case 'fallen': return { side: 'A', list: mine.units.filter((u) => !u.alive && !u.queen) };
    default: return null;
  }
}
// Ячейка способности k (0 — с 25-го уровня, 1 — с 50-го) у тянки: можно ли применить и почему нет
function abState(st, me, k) {
  const id = me?.ab?.[k], A = abOf(id);
  if (!A) return null;
  const cost = abCostOf(id), cd = me.acd?.[k] || 0, used = !!(A.once && me.once?.[id]);
  const tg = abTargets(st, me, id), noTarget = !!tg && !tg.list.length;
  // evenEmb — способность работает и в Смущении («Очищение»); сон и похищение останавливают и её
  return { id, A, cost, cd, used, tg, noTarget, ok: (A.evenEmb ? !me.sleep : !idle(me)) && !me.away && !cd && !used && !noTarget && myEnergy(st) >= cost };
}
// цели выбранной сейчас способности — их подсвечивает renderBattle (на подиуме — target, в запасе — pick)
let AB_T = null;
const abPick = (side, u) => !!(AB_T && AB_T.side === side && AB_T.list.includes(u));
// почему ячейка закрыта в этом бою, хотя уровень карты позволяет: остров (в бою с другом — меньший из двух)
const abIslandText = (k) => (S.battle?.pvp && !S.battle?.gmode ? $t('в этом бою закрыта') : AB()?.from?.[k] || $t('в этом бою закрыта'));
function abCellHtml(st, sel, k) {
  const lv = AB().levels[k], s = abState(st, sel, k);
  if (!s) return `<button class="btn ux-cell ux-lock" data-a="abLock" data-k="${k}">${ICON_LOCK}<span class="ux-nm">${sel.level < lv ? $t('с {0} уровня', lv) : abIslandText(k)}</span></button>`;
  const on = S.mode === `ab${k}`;
  const note = s.cd ? $t('через {0} х.', s.cd) : s.used ? $t('использована') : s.noTarget ? $t('нет цели') : on && !s.tg ? $t('нажми ещё раз') : !s.cost ? $t('бесплатно') : '';
  return `<button class="btn ux-cell${on ? ' on' : ''}${s.cd || s.used ? ' ux-wait' : ''}" data-a="mode" data-m="ab${k}" ${s.ok ? '' : 'disabled'}><span class="ux-nm">${esc(s.A.name)}</span><span class="ux-st">${note ? `<small>${note}</small>` : `${pipsHtml(s.cost)}${s.A.once ? `<small>${$t('раз за бой')}</small>` : ''}`}</span></button>`;
}

// Удар до цели не дойдёт (hitPreview why): подпись вместо «−N» у её Харизмы и пояснение по удержанию (statTip); из
// нескольких ударов способности не дойдёт только первый — строка HIT_WHY_FIRST; что поменяло силу удара — HIT_MOD
const HIT_WHY = { miss: () => $t('мимо'), mirror: () => $t('отразит'), mirage: () => $t('морок') };
const HIT_WHY_TIP = {
  miss: () => $t('<b>Мимо</b> — твоя тянка ослеплена: её следующий удар уйдёт мимо.'),
  mirror: () => $t('<b>Отразит</b> — удар вернётся той, кто ударила.'),
  mirage: () => $t('<b>Морок</b> — удар уйдёт в иллюзию, урона не будет.'),
};
const HIT_WHY_FIRST = {
  miss: () => $t('Первый удар уйдёт мимо: твоя тянка ослеплена.'),
  mirror: () => $t('Первый удар вернётся той, кто ударила.'),
  mirage: () => $t('Первый удар уйдёт в морок.'),
};
const pctSigned = (n) => `${n > 0 ? '+' : '−'}${Math.abs(n)}%`;
const HIT_MOD = {
  bond: (n) => $t('«Узы верса» {0}', pctSigned(n)),
  moon: (n) => $t('Луна недели {0}', pctSigned(n)),
  heat: (n) => $t('накал {0}', pctSigned(n)),
  boss: (n) => $t('верс злодея {0}', pctSigned(n)),
  resist: (n) => $t('привычный ему стиль {0}', pctSigned(n)),
  mark: (n) => $t('«Мишень» {0}', pctSigned(n)),
};
// Что у бойца меняется по ходу боя (сама карта — нет): классы, отметки, полоска и число Харизмы.
function unitParts(st, side, i) {
  const u = st.sides[side].units[i];
  const pct = Math.max(0, u.hp / u.maxHp);
  const key = side + i;
  const was = S.hpSeen?.has(key) ? S.hpSeen.get(key) : pct;
  S.hpSeen?.set(key, pct);
  const moved = Math.abs(was - pct) > 0.001;
  // --p и --f — доли (сейчас и было): полоса едет масштабом (skin.css), ширина в % остаётся для прежних стилей
  const hpMove = moved ? ` move" style="--from:${was * 100}%;--f:${was.toFixed(4)};--p:${pct.toFixed(4)};width:${pct * 100}%` : `" style="--p:${pct.toFixed(4)};width:${pct * 100}%`;
  const cls = ['unit'];
  if (!u.alive) cls.push('dead');
  if (u.queen) cls.push('queen');
  // в Смущении тянка выглядит сходившей — кроме той, что и в нём может применить способность («Очищение»)
  const evenEmb = side === 'A' && u.emb && !u.sleep && !u.acted && [0, 1].some((k) => abOf(u.ab?.[k])?.evenEmb && abState(st, u, k)?.ok);
  if (side === 'A' && st.active === 'A' && (u.acted || idle(u)) && u.alive && !evenEmb) cls.push('acted');
  if (u.away && u.alive) cls.push('ux-away'); // похищена: на подиуме её сейчас нет
  if (u.sleep && u.alive) cls.push('ux-sleep');
  if (u.guard && u.alive) cls.push('ux-guard'); // «Страж»: карта выдвинута вперёд
  const abCls = abyss.unitCls(st, side, u); // Бездна: зачарованная — лиловая с печатью-сердцем (abyss.js, Чары)
  if (abCls) cls.push(abCls);
  if (side === 'A' && S.sel === i) cls.push('sel');
  // три состояния с постоянным цветом (разбор боя 16.11.2026): sel — действует (золото), target — цель (красно-розовый
  // с прицелом), ready — ждёт своего хода (спокойный лиловый); сходившая — затемнена (acted)
  // под Чарами (Бездна) она в этот ход не твоя — не «ждёт хода»
  else if (side === 'A' && st.active === 'A' && st.status === 'active' && !S.autoBattle && u.alive && !u.acted && !(u.thrall > 0) && !idle(u) && st.sides.A.field.includes(i) && myUnit(st, u) && !duoDone(st)) cls.push('ready');
  if (side === 'A' && !myUnit(st, u)) cls.push('ux-mate'); // 2 на 2: тянка напарника
  // второй разбор боя 16.11.2026, п. 1: прогноз удара — не плашкой «~111» поверх лица цели, а на её полосе Харизмы
  // (штрихованный кусок — сколько снимет, щит берёт удар первым) и числом «−111» рядом с Харизмой; удар её добьёт —
  // вместо числа «добьёт»
  // 05.12.2026: прогноз считает hitPredict — со всем, что меняет удар на сервере («Узы верса» Бездны, Луна, накал, барьер,
  // отражение, «Ослепление»…); удар не дойдёт совсем — вместо числа почему: «мимо», «отразит», «морок»
  let pv = null, adv = 0;
  const myTurn = st.active === 'A' && st.status === 'active' && !S.animating && !S.autoBattle && !duoDone(st);
  if (myTurn && S.sel !== null) {
    const me = st.sides.A.units[S.sel];
    if (side === 'B' && (S.mode === 'attack' || (S.mode === 'skill' && (me.role === 'star' || me.role === 'rebel')))) {
      if (enemyTargetsOf(st).includes(u)) {
        cls.push('target');
        pv = hitPredict(st, me, u, hitOpts(me));
        // третий разбор боя, п. 2: стрелка стиля в прогнозе — ▲ твой стиль бьёт её стиль, ▼ её стиль бьёт твой
        const R = S.roster.styles;
        adv = R[me.style]?.beats === u.style ? 1 : R[u.style]?.beats === me.style ? -1 : 0;
      }
    }
    if (side === 'A' && S.mode === 'skill' && me.role === 'muse' && u.alive && st.sides.A.field.includes(i)) cls.push('target');
    // цель выбранной способности; у удара способности — сколько примерно снимет
    if (abPick(side, u)) {
      cls.push('target');
      // прогноз удара способности — на полосе Харизмы цели, как у удара и навыка (плашку «~N» поверх лица сняли 16.11.2026).
      // Строка с плашкой пришла с веткой test 18.11 и роняла отрисовку боя: «hint is not defined» (19.11.2026)
      const o = side === 'B' ? hitOpts(me) : null;
      if (o) {
        pv = hitPredict(st, me, u, o);
        const R = S.roster.styles;
        adv = R[me.style]?.beats === u.style ? 1 : R[u.style]?.beats === me.style ? -1 : 0;
      }
    }
  }
  // п. 4: готовность навыка на карте: на перезарядке — число ходов на значке роли (у обеих сторон). Кольцо цвета роли
  // вокруг значка у готовых снято (18.11.2026, хозяин игры: «кружки ролей отличаются»): sk-ready осталось только для подсказки
  const cd = u.alive && u.cd > 0 ? u.cd : 0;
  if (cd) cls.push('sk-cd');
  else if (side === 'A' && myTurn && myUnit(st, u) && u.alive && !u.acted && !(u.thrall > 0) && !idle(u) && st.sides.A.field.includes(i) && myEnergy(st) >= skillCostOf(u)) cls.push('sk-ready');
  const pred = pv ? pv.dmg : 0, ko = !!pv?.ko;
  const after = pred > 0 ? pv.hp / u.maxHp : pct;
  const why = !pred && pv?.why ? HIT_WHY[pv.why] : '';
  // п. 6 второго разбора — метка «+15% Шарма» на картах стиля темы дня — снята («давай уберем 15% шарма надпись»):
  // тема дня — в шапке боя и на заставке «vs»
  return {
    cls: cls.join(' '),
    badges: `${u.queen && S.CARDS[u.id] && u.style !== S.CARDS[u.id].style ? `<span class="q-style">${ICON.style[u.style]}${esc(S.roster.styles[u.style].label)}</span>` : ''}${bossBadges(st, side, u)}${abyss.badges(st, side, u)}${u.taunt ? `<span class="tn st-ic" aria-label="${$t('Провокация')}">${ST_TAUNT}</span>` : ''}${u.emb ? stTag('em', 'st-emb', $t('Смущена')) : ''}${u.alive && u.away ? $t('<span class="ux-aw">похищена</span>') : u.alive && u.sleep ? stTag('sl', 'st-sleep', $t('Спит')) : ''}`,
    sts: stHtml(st, side, u),
    tr: traceHtml(st, side, u),
    tri: traceHtml(st, side, u, true),
    // полоска пересобирается целиком при каждом изменении, поэтому анимация попадания/лечения
    // висит на свежем .hp-in и проигрывается заново на каждое событие
    hp: `<span class="hp-in ${moved ? (pct < was ? 'hit' : 'heal') : ''} ${pct < 0.3 ? 'is-low' : ''}">${was > pct + 0.001 ? `<b class="hp-ghost" style="--from:${was * 100}%;--f:${was.toFixed(4)};--p:${pct.toFixed(4)};width:${pct * 100}%"></b>` : ''}<i class="${pct < 0.3 ? 'low' : pct < 0.6 ? 'mid' : ''}${hpMove}"></i>${pct > was + 0.001 ? `<em class="hp-heal" style="left:${was * 100}%;width:${(pct - was) * 100}%"></em>` : ''}${u.shield ? `<s style="width:${Math.min(100, (u.shield / u.maxHp) * 100)}%"></s>` : ''}${pred > 0 && pct > after ? `<b class="hp-pred${ko ? ' ko' : ''}" style="left:${(after * 100).toFixed(2)}%;width:${((pct - after) * 100).toFixed(2)}%"></b>` : ''}</span>`,
    hpn: `${Math.max(0, u.hp)}${u.shield ? ` +${u.shield}` : ''}`,
    cut: pred > 0 ? `<b class="hpc${ko ? ' ko' : ''}${adv > 0 ? ' up' : adv < 0 ? ' dn' : ''}">${adv ? '<i class="adv" aria-hidden="true"></i>' : ''}${ko ? $t('добьёт') : `−${pred}`}</b>`
      : why ? `<b class="hpc no" data-why="${pv.why}">${why()}</b>` : '',
    // цвет роли и число ходов до навыка — переменными на бойце (skin.css: .sk-ready .rl, .sk-cd .rl::after)
    rt: ROLE_TINT[u.role] || '#ec8fff',
    cdv: `'${cd}'`,
    vars: `--rt:${ROLE_TINT[u.role] || '#ec8fff'};--cd:'${cd}'`,
    moved,
    hit: moved && pct < was,
  };
}

function unitHtml(st, side, i, extra = '') {
  if (i === null || i === undefined) return '<div class="unit empty"></div>';
  const u = st.sides[side].units[i];
  const p = unitParts(st, side, i);
  // ряд под полосой: Харизма и, когда тянка — цель, прогноз удара рядом (.hpc)
  return `<div class="${p.cls}" data-a="unit" data-s="${side}" data-u="${i}" style="${p.vars}" ${extra}>
    <i class="pod" aria-hidden="true"><i class="pod-ring"></i></i>${cardHtml(u.id, { unit: u, noVerse: true, captain: u.captain, under: `<div class="ux-tri" aria-hidden="true">${p.tri}</div>` })}<i class="u-dim" aria-hidden="true"></i><div class="ux-trs" aria-hidden="true">${p.tr}</div>
    <div class="badges">${p.badges}</div><div class="ux-sts">${p.sts}</div>
    <div class="hp">${p.hp}</div>
    <div class="hpr"><div class="hpn">${p.hpn}</div><span class="hpc-w">${p.cut}</span></div>
  </div>`;
}

// обновить бойца на месте, не пересоздавая карту
const setHtml = (el, html) => { if (el && el._h !== html) { el.innerHTML = html; el._h = html; } };
function patchUnit(el, st, side, i) {
  const p = unitParts(st, side, i);
  if (el.className !== p.cls) el.className = p.cls;
  if (el._v !== p.vars) { el._v = p.vars; el.style.setProperty('--rt', p.rt); el.style.setProperty('--cd', p.cdv); }
  setHtml(el.querySelector('.badges'), p.badges);
  setHtml(el.querySelector('.ux-sts'), p.sts);
  setHtml(el.querySelector('.ux-trs'), p.tr);
  setHtml(el.querySelector('.ux-tri'), p.tri);
  const hp = el.querySelector('.hp');
  if (hp && (p.moved || hp._h !== p.hp)) { hp.innerHTML = p.hp; hp._h = p.hp; }
  const n = el.querySelector('.hpn');
  if (n && n.textContent !== p.hpn) {
    n.textContent = p.hpn;
    // число «тикает» на попадании и лечении; два одинаковых класса по очереди — анимация стартует заново без чтения раскладки
    if (p.moved) { const was = n.classList.contains('ux-tick-a'); n.classList.toggle('ux-tick-a', !was); n.classList.toggle('ux-tick-b', was); }
  }
  setHtml(el.querySelector('.hpc-w'), p.cut);
  // удар — короткий импульс по платформе под картой (разбор боя 16.11.2026); те же два класса по очереди, что у числа
  const pod = p.hit && el.querySelector('.pod');
  if (pod) { const was = pod.classList.contains('hit-a'); pod.classList.toggle('hit-a', !was); pod.classList.toggle('hit-b', was); }
}

// классы карты в запасе: «можно выбрать» — своя, пока выбирается замена; в бою 2 на 2 запас напарника — ux-mate
const miniCls = (st, side, u) => `mini ${u.alive ? '' : 'dead'} ${(side === 'A' && S.mode === 'swap' && u.alive && myUnit(st, u)) || abPick(side, u) ? 'pick' : ''}${abPick(side, u) ? ' ux-tg' : ''}${side === 'A' && !myUnit(st, u) ? ' ux-mate' : ''}`;
function miniHtml(st, side, i) {
  const u = st.sides[side].units[i];
  // mini: без искр ауры — в запасе они скрыты (.mini .card .aura b), а элементы всё равно стоили пересчёта стилей
  return `<div class="${miniCls(st, side, u)}" data-a="reserve" data-s="${side}" data-u="${i}">${cardHtml(u.id, { unit: u, noVerse: true, mini: true })}</div>`;
}

// Состав на подиуме и в запасе: пока он тот же, бой не пересобирается, а обновляется точечно.
function battleKey(b, st) {
  const k = (s) => `${s.field.join(',')}/${s.reserve.join(',')}/${s.units.map((u) => (u.alive ? 1 : 0)).join('')}`;
  return `${b.id}|${k(st.sides.A)}|${k(st.sides.B)}`;
}
const ICON_SWAP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5"/></svg>';
// значки нижней панели боя: автобой (повтор), автоход (один шаг), остановить, «Завершить ход» (стрелка), выбери тянку (вниз)
const ICON_AUTO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 11a7.5 7.5 0 0 1 13-4.6L19.5 8M19.5 4v4h-4M19.5 13a7.5 7.5 0 0 1-13 4.6L4.5 16M4.5 20v-4h4"/></svg>';
const ICON_STEP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.5v13l10-6.5z" fill="currentColor"/><path d="M18.5 5.5v13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5l7 7-7 7"/></svg>';
// значки меню боя: вернуться (▶), выйти (дверь со стрелкой), сдаться (белый флаг)
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';
const ICON_EXIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M14 8l4 4-4 4M18 12H9"/></svg>';
const ICON_FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M6.5 4.5h11l-2.5 4 2.5 4h-11z" fill="currentColor"/></svg>';
const ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v14M6 12l6 6 6-6"/></svg>';
// Вдохновение — кристаллы. Надпись «Вдохновение 2/5» справа от них (разбор боя утром 16.11.2026) повторяла их же —
// второй разбор (п. 7) её снял: число осталось подписью для чтения с экрана, а справа в строке — твоя плашка (п. 9)
const energyText = (energy, count) => $t('Вдохновение {0}/{1}', energy, count);
const energyHtml = (energy, count) => Array.from({ length: count }, (_, k) => `<i class="${k < energy ? 'on' : ''}"></i>`).join('');
// цена действия — те же кристаллы (п. 7): не хватает — красным контуром
const costPips = (n, energy) => `<small class="cost${energy < n ? ' short' : ''}" aria-label="${$t('{0} Вдохн.', n)}">${'<i></i>'.repeat(n)}</small>`;
// Состояния на карте — значками, не словами капсом поверх арта (третий разбор боя 16.11.2026, п. 10): провокация — значок
// роли Иконы (это её навык). Длится ровно до следующего хода её стороны, поэтому числа ходов нет; что это — по удержанию (statTip)
const ST_TAUNT = '<img src="/visuals/icons/role-icon.webp?v=1" alt="" width="160" height="160">';
// «Смущена» и «Спит» — нарисованные наклейки с надписью (19.11.2026, хозяин игры: «сгень для смущения еще отдельный значок с
// текстом и для сна»; до этого — румянец «////» в кружке и голое слово «спит»): Nano Banana Pro, visuals/icons/st-emb|st-sleep.webp,
// у английского игрока — st-emb-en|st-sleep-en.webp («Flustered», «Asleep»); заявка — tools/prompts/battle-status-stickers.md.
// Стоят в нижней половине карты, над звёздами и именем, а не на лице (skin.css, «наклейки состояний»); что это — по удержанию
const stTag = (k, img, label) => `<span class="${k} st-tag" role="img" aria-label="${label}"><img src="/visuals/icons/${img}${lang() === 'en' ? '-en' : ''}.webp?v=1" alt="" width="${k === 'sl' ? 242 : 246}" height="${k === 'sl' ? 140 : 121}" draggable="false"></span>`;
// «Бой ×2» (кнопка ускорения в шапке боя у премиум-пропуска, третий разбор боя 16.11.2026, п. 8) убран целиком 21.11.2026
// (хозяин игры: «давай уберем 2х бой полностью»): бои идут с одной скоростью, в шапке — только «⋯»
// п. 9: плашки игроков — как на заставке «vs». Ава соперника в шапке: фото живого соперника (если он его не скрыл), иначе
// и у бота — карта его капитана, в Испытании — босс. Твоя — справа в строке Вдохновения: ава как в профиле, ник и кубки
function oppAvaHtml(b, st) {
  const o = b.opp || {}, B = st.sides.B;
  const cap = st.trial ? B.units[st.trial.queen ?? 0] : (B.units.find((x) => x.captain) || B.units[0]);
  return playerAva({ id: o.photo ? o.id : null, photo: o.photo, avatar: cap?.id, avatarAlt: cap?.alt });
}
// плашка нижней стороны: свой ник, кубки и ава; у зрителя чужого боя гильдии (S.battle.watch) — позвавшего (host)
const meChipHtml = () => {
  const w = S.battle?.watch ? S.battle.host || {} : null;
  const nick = w ? S.battle.watch.a.join(' & ') || w.nick || '' : S.me?.nick || '', tro = w ? w.trophies : S.me?.trophies || 0;
  return `<div class="b-me"><span class="b-me-t"><b>${esc(nick)}</b>${tro != null ? `<small>${ICON.trophy.replace('<svg', '<svg width="11" height="11" fill="currentColor"')}${fmt(tro)}</small>` : ''}</span><span class="b-me-ava" aria-hidden="true">${playerAva(w || myAva())}</span></div>`;
};
// п. 11: подпись запаса — сколько в нём живых (число — в <b>: на тёмной плашке оно белое, слово — сиреневое; skin.css)
function resHtml(st, side) {
  const S2 = st.sides[side], alive = S2.reserve.filter((i) => S2.units[i].alive).length;
  const minis = `${S2.reserve.map((i) => miniHtml(st, side, i)).join('')}${S2.units.filter((u) => !u.alive).map((u) => miniHtml(st, side, u.i)).join('')}`;
  return minis ? `<span class="res-n">${$t('запас · {0}', `<b>${alive}</b>`)}</span><span class="res-fan">${minis}</span>` : '';
}

function renderBattle() {
  const b = S.battle;
  if (!b) return;
  const st = S.shadow || b.state;
  const A = st.sides.A, B = st.sides.B;
  const duo = isDuo(st), done = duoDone(st); // 2 на 2: свой ход сделан — ждём напарника (или вышел из боя)
  const canPlay = !b.watch && st.active === 'A' && st.status === 'active' && !S.animating && !done; // зритель не ходит
  const myTurn = canPlay && !S.autoBattle;
  const sel = S.sel !== null ? A.units[S.sel] : null;
  const energy = myEnergy(st);
  const maxE = (duo ? duoMaxE() : S.roster.battle.maxEnergy) + 1;
  const pipCount = Math.max(maxE - 1, energy);
  const ab = abOn(st) && !b.watch; // в бою есть ячейки способностей: три ячейки вместо ряда действий, «Позировать» и «Замена» — в нижнем ряду
  const canSel = myTurn && !!sel && sel.alive && !sel.acted && !sel.away && !(sel.thrall > 0); // под Чарами (Бездна) — ходит за главаря
  const hasRes = canSel && A.reserve.some((i) => A.units[i].alive && myUnit(st, A.units[i]));
  const abK = canSel ? abMode(S.mode) : -1, abSel = abK >= 0 ? abState(st, sel, abK) : null;
  AB_T = abSel?.ok && abSel.tg ? abSel.tg : null;
  let acts = '';
  if (b.watch) {
    acts = `<div class="caption auto-caption ux-watch-cap"><i aria-hidden="true"></i>${$t('Ты смотришь бой · внизу — {0}', esc(b.watch.a.join(' & ')))}</div>`;
  } else if (S.autoBattle) {
    acts = $t('<div class="caption auto-caption"><i aria-hidden="true"></i>Команда ходит сама</div>');
  } else if (myTurn) {
    if (canSel) {
      const sk = skillOf(sel);
      const canSk = !idle(sel) && sel.cd === 0 && energy >= skillCostOf(sel);
      // навык без выбора цели выбран — на ячейке «нажми ещё раз», как у способности без цели
      const skAgain = S.mode === 'skill' && !!sk.hint && !!skillAuto(st, sel);
      // значок действия — в углу кнопки, места не занимает: удар — стиль тянки, навык — её роль, замена — стрелки
      acts = ab ? `<div class="acts ux-ab">
        <button class="btn ux-cell${S.mode === 'skill' ? ' on' : ''}${sel.cd > 0 ? ' ux-wait' : ''}" data-a="mode" data-m="skill" ${canSk ? '' : 'disabled'}><i class="ux-act-ic" aria-hidden="true">${ROLE_ICONS[sel.role] || ''}</i><span class="ux-nm">${esc(sk.name)}</span><span class="ux-st">${sel.cd > 0 ? `<small>${$t('через {0} х.', sel.cd)}</small>` : skAgain ? `<small>${$t('нажми ещё раз')}</small>` : pipsHtml(skillCostOf(sel))}</span></button>
        ${abCellHtml(st, sel, 0)}${abCellHtml(st, sel, 1)}
      </div>` : `<div class="acts">
        <button class="btn ${S.mode === 'attack' ? 'on' : ''}" data-a="mode" data-m="attack" ${idle(sel) || energy < 1 ? 'disabled' : ''}><i class="ux-act-ic" aria-hidden="true">${ICON.style[sel.style] || ''}</i>${$t('Позировать')}${costPips(1, energy)}</button>
        <button class="btn ${S.mode === 'skill' ? 'on' : ''}" data-a="mode" data-m="skill" ${canSk ? '' : 'disabled'}><i class="ux-act-ic" aria-hidden="true">${ROLE_ICONS[sel.role] || ''}</i>${esc(sk.name)}${sel.cd > 0 ? `<small>${$t('через {0} х.', sel.cd)}</small>` : costPips(skillCostOf(sel), energy)}</button>
        <button class="btn ${S.mode === 'swap' ? 'on' : ''}" data-a="mode" data-m="swap" ${hasRes && energy >= 1 ? '' : 'disabled'}><i class="ux-act-ic" aria-hidden="true">${ICON_SWAP}</i>${$t('Замена')}${costPips(1, energy)}</button>
      </div>`;
    } else {
      // подсказку «Зажми цифру на карте…» второй разбор (п. 2) снял: у цифр на карте теперь свои значки
      acts = `<div class="caption small muted b-pick">${sel && sel.emb ? $t('Она в Смущении — можно только заменить') : `<i class="b-pick-ic" aria-hidden="true">${ICON_DOWN}</i>${$t('Выбери свою тянку внизу')}`}</div>`;
    }
  } else if (st.status === 'active' && st.active === 'B') {
    // п. 10: ход соперника — не просто погасшие кнопки, а кто сейчас ходит
    acts = `<div class="caption small muted b-wait"><span class="b-wait-ava" aria-hidden="true">${oppAvaHtml(b, st)}</span><span>${duo ? $t('Ход соперников…') : $t('Ход соперника…')}</span></div>`;
  } else if (done && st.active === 'A' && st.status === 'active') {
    acts = `<div class="caption small muted">${st.duo.out.A[duoSeat()] ? $t('Ты вышел из боя — за тебя ходит ИИ') : $t('Твой ход сделан — ждём напарника')}</div>`;
  }
  const caption = S.caption || (st.status !== 'active' ? '' : st.active === 'A' ? (duo ? (done ? $t('Ждём напарника…') : $t('Ваш ход')) : $t('Твой ход'))
    : duo ? $t('Ход соперников…') : $t('Ход соперника…'));
  // выбрана способность или навык роли — на месте подписи хода название и что он делает. У навыка это SKILLS.hint
  // (18.11.2026); старый сервер его не шлёт — тогда подписи у навыка нет, как раньше
  const skSel = canSel && S.mode === 'skill' && skillOf(sel)?.hint ? skillOf(sel) : null;
  const capHint = S.caption ? null : abSel ? abSel.A : skSel;
  const capHtml = capHint ? `<b>${esc(capHint.name)}</b>${esc(capHint.hint || '')}` : esc(caption);
  // в Испытании жюри нет — важнее, сколько своих ходов осталось
  const maxT = S.roster.battle.maxTurns, rem = Math.max(0, maxT - st.turn + 1);
  const myLeft = st.active === 'A' ? Math.ceil(rem / 2) : Math.floor(rem / 2);
  const heat = heatPct(st, st.turn);
  const turnHtml = st.trial || st.abyss ? `${$t('Твоих ходов')}<br><b>${$t('{0} из {1}', myLeft, maxT / 2)}</b>`
    : `${$t('Ход {0} / {1}', `<b class="ux-turn-n">${Math.min(st.turn, maxT)}</b>`, maxT)}<br>${heat ? `<b class="b-heat">${$t('накал +{0}%', heat)}</b>` : st.theme ? `${ICON.style[st.theme.style].replace('<svg', '<svg width="11" height="11"')} ${esc(st.theme.name)}` : ''}`;
  const qBar = queenBarHtml(st);
  const abBar = abyss.barHtml(st, b, heat); // Бездна: приёмы главаря, звезда скорости (и накал — у отряда он есть)
  // автобой (ИИ доигрывает бой с навыками) — со стартовым набором (me.autoBattle); без него — «Автоход»:
  // один ход за игрока, без навыков. data-a у обеих одна — на неё указывает шаг обучения
  // оформление панели (16.11.2026, «давай лучше оформим эти панели с кнопками»): обе кнопки — косые плашки одной формы,
  // «Автобой» / «Автоход» — тёмная со значком (повтор — весь бой, ▶ — один ход), «Завершить ход» — розовая со стрелкой
  const autoHtml = S.me?.autoBattle
    ? `<button class="btn auto-toggle ux-slash${S.autoBattle ? ' on' : ''}" data-a="battleAuto" aria-pressed="${S.autoBattle}" ${canPlay || S.autoBattle ? '' : 'disabled'}><i class="b-bi" aria-hidden="true">${S.autoBattle ? ICON_STOP : ICON_AUTO}</i><span>${S.autoBattle ? $t('Остановить авто') : $t('Автобой')}</span></button>`
    : `<button class="btn auto-toggle ux-slash" data-a="battleAuto" ${myTurn ? '' : 'disabled'}><i class="b-bi" aria-hidden="true">${ICON_STEP}</i><span>${$t('Автоход')}</span></button>`;
  // время хода — полоска под шапкой боя (#timerbar; 18.11.2026, хозяин игры: «убери шансы на победу и оставь полоску
  // времени» — до этого полоска шла слоем внутри «Завершить ход», а под шапкой стоял перевес команд); последние 10 с —
  // числом на кнопке «Завершить ход» (endSec);
  // п. 8: Вдохновение ещё есть и есть кому ходить — на кнопке «ещё N»: не закончить ход случайно, не потратив его
  const hasResA = A.reserve.some((i) => A.units[i].alive && myUnit(st, A.units[i]));
  const canDo = myTurn && energy > 0 && A.field.some((i) => i !== null && A.units[i].alive && myUnit(st, A.units[i]) && !A.units[i].acted && !A.units[i].away && !(A.units[i].thrall > 0) && (!idle(A.units[i]) || hasResA));
  // с ячейками способностей «Позировать» и «Замена» — здесь же, в нижнем ряду: выбрана тянка — они её, нет — выключены
  const baseBtn = (m, icon, label, on) => `<button class="btn ux-base${S.mode === m ? ' on' : ''}" data-a="mode" data-m="${m}" ${on ? '' : 'disabled'}><i class="ux-act-ic" aria-hidden="true">${icon}</i>${label}<span class="ux-st">${pipsHtml(1)}</span></button>`;
  const btnsHtml = b.watch ? `<button class="btn primary ux-slash ux-end" data-a="watchOut"><span>${$t('Выйти из просмотра')}</span></button>` : `${ab ? `${baseBtn('attack', (sel && ICON.style[sel.style]) || '', $t('Позировать'), canSel && !idle(sel) && energy >= 1)}${baseBtn('swap', ICON_SWAP, $t('Замена'), canSel && hasRes && energy >= 1)}` : ''}${autoHtml}
        <button class="btn primary ux-slash ux-end" data-a="endTurn" ${myTurn ? '' : 'disabled'}><span>${duo ? $t('Готово') : $t('Завершить ход')}<i class="b-bi end-arr" aria-hidden="true">${ICON_NEXT}</i></span>${canDo ? `<em class="end-left">${$t('ещё {0}', energy)}<i aria-hidden="true"></i></em>` : ''}<b class="end-sec" id="endsec"></b></button>`;
  const root = battleRoot();
  root.dataset.turn = st.status === 'active' ? st.active : '';
  const host = root.querySelector('.b-host');
  const key = battleKey(b, st);
  if (host.dataset.key !== key || !host.firstElementChild) {
    host.dataset.key = key;
    host.innerHTML = `<div class="battle${st.trial ? ' trial' : ''}${st.abyss ? ' ab' : ''}${st.abyss && st.trial && B.units.length > 1 ? ' ab-guards' : ''}${duo ? ' ux-duo' : ''}">
    ${st.abyss && !st.trial ? '<i class="ab-heat" aria-hidden="true"></i>' : ''}
    <div class="b-top">
      <div class="b-ava" aria-hidden="true">${oppAvaHtml(b, st)}</div>
      <div class="opp"><b>${esc(b.abyss ? abyss.title(b) : b.opp.name)}</b><span class="small muted">${b.abyss ? abyss.subtitle(b) : b.opp.kind === 'queen' ? `${b.trial?.raid ? $t('Рейд · {0}', esc(b.trial?.rule?.text || '')) : $t('Испытание {0} · {1}', STEP_R[(b.trial?.step || 1) - 1], esc(b.trial?.rule?.text || ''))}` : b.opp.kind === 'gwar' ? `${$t('битва гильдий')}${b.opp.guild ? ` · ${esc(b.opp.guild)}` : ''}` : b.gmode ? `${esc(gd.modeLabel(b.gmode.mode, b.gmode.rule))} · ${$t('бой гильдии')}` : `${b.opp.kind === 'bot' ? $t('тренировка') : `${b.opp.kind === 'friend' ? $t('дружеский бой') : b.opp.kind === 'duel' ? $t('живой бой') : $t('защита игрока')} · ${fmt(b.opp.trophies)} ${ICON.trophy.replace('<svg', '<svg width="11" height="11" fill="currentColor"')}`}`}</span></div>
      <div class="b-turn">${turnHtml}</div>
      <button class="btn" style="padding:7px 9px" data-a="battleMenu">⋯</button>
    </div>
    <div class="timer" aria-hidden="true"><i id="timerbar"></i></div>
    ${qBar ? `<div class="q-bar">${qBar}</div>` : ''}
    ${abBar ? `<div class="ab-bar">${abBar}</div>` : ''}
    <i class="b-gap" aria-hidden="true"></i>
    <div class="b-side opp-side">
      ${duo ? `${duoBaysHtml('B')}<div class="b-res ux-duo-row">${duoRowHtml(st, 'B')}</div>`
        : `<div class="b-res">${resHtml(st, 'B')}</div>`}
      <div class="b-field" data-tut="enemy">${B.field.map((i) => unitHtml(st, 'B', i)).join('')}</div>
    </div>
    <div class="b-mid"><div class="caption${capHint ? ' ux-hint' : ''} ${capHtml !== S.shownCaption ? 'new' : ''}" id="caption">${capHtml}</div></div>
    <div class="b-side">
      ${duo ? duoBaysHtml('A') : ''}<div class="b-field" data-tut="mine">${(duo ? duoField(st, 'A') : A.field).map((i) => unitHtml(st, 'A', i)).join('')}</div>
      ${duo ? `<div class="b-res ux-duo-row">${duoRowHtml(st, 'A')}</div>`
        : `<div class="b-res">${resHtml(st, 'A')}</div>`}
      ${emoBtnHtml(b)}
    </div>
    <i class="b-gap" aria-hidden="true"></i>
    <div class="b-bottom${ab ? ' ux-abp' : ''}">
      <div class="b-erow"><div class="b-etray"><div class="energy" aria-label="${esc(energyText(energy, pipCount))}">${energyHtml(energy, pipCount)}</div><small class="e-lbl">${$t('Вдохновение')}</small></div>${meChipHtml()}</div>
      <div class="acts-wrap">${acts}</div>
      <div class="btns${ab ? ' ux-row4' : ''}">${btnsHtml}</div>
    </div>
  </div>`;
    host.querySelector('#caption')._h = capHtml;
    host.querySelector('.b-turn')._h = turnHtml;
    host.querySelector('.acts-wrap')._h = acts;
    host.querySelector('.b-bottom .btns')._h = btnsHtml;
  } else {
    setHtml(host.querySelector('.b-turn'), turnHtml);
    if (qBar) setHtml(host.querySelector('.q-bar'), qBar);
    if (abBar && host.querySelector('.ab-bar')) setHtml(host.querySelector('.ab-bar'), abBar);
    for (const side of ['A', 'B']) {
      for (const i of st.sides[side].field) if (i !== null) { const el = unitEl(side, i); if (el) patchUnit(el, st, side, i); }
    }
    host.querySelectorAll('.mini').forEach((m) => {
      const u = st.sides[m.dataset.s].units[Number(m.dataset.u)];
      const cls = miniCls(st, m.dataset.s, u);
      if (m.className !== cls) m.className = cls;
    });
    if (duo) host.querySelectorAll('.ux-duo-tagw').forEach((w) => setHtml(w, duoTagHtml(st, w.dataset.s, Number(w.dataset.o))));
    const cap = host.querySelector('#caption');
    if (cap && cap._h !== capHtml) {
      cap.innerHTML = capHtml; cap._h = capHtml;
      cap.classList.toggle('ux-hint', !!capHint);
      cap.classList.remove('new'); void cap.offsetWidth; cap.classList.add('new');
    }
    const en = host.querySelector('.energy');
    const pips = en.querySelectorAll('i');
    if (pips.length !== pipCount) en.innerHTML = energyHtml(energy, pipCount);
    else pips.forEach((pp, k) => pp.classList.toggle('on', k < energy));
    en.setAttribute('aria-label', energyText(energy, pipCount));
    // кнопки действий выезжают, когда появились (выбрали тянку), а не при каждой смене режима — skin.css, .acts.ux-in
    const aw = host.querySelector('.acts-wrap'), hadActs = !!aw.querySelector('.acts');
    setHtml(aw, acts);
    if (!hadActs) aw.querySelector('.acts')?.classList.add('ux-in');
    setHtml(host.querySelector('.b-bottom .btns'), btnsHtml);
  }
  // Бездна, накал (05.12.2026, хозяин игры выбрал «5»): края арены светятся — ступень на каждые +25% урона, свечение стоит,
  // переход один (блок ABYSS07 skin.css); у злодея накала нет (st.trial) — и свечения нет
  const hv = host.querySelector('.ab-heat');
  if (hv) { const lv = heat ? String(Math.min(7, Math.max(1, Math.round(heat / 25)))) : ''; if ((hv.dataset.lv || '') !== lv) hv.dataset.lv = lv; }
  abyss.sync(st, host); // Бездна: нить Чар от главаря к зачарованной (abyss.js) — по картам, уже стоящим на местах
  S.shownCaption = capHtml;
  S.energySeen = energy;
  tickTimer();
  tut.refresh();
}

// Полоска времени хода (#timerbar, transform: scaleX). Стоит на нуле или на единице — доезжает туда за 0,45 с, как
// раньше. Идёт отсчёт — один переход на весь остаток хода: до 11.11.2026 цель полоски ставилась заново каждые 0,45 с,
// и каждый такой переход будил страницу, хотя сам шёл на видеочипе (браузер считает на главном потоке начало и
// последние ~35 мс любой конечной анимации). Экран боя, пока игрок думает, держал 22 пересчёта стилей в секунду и
// 31–50 мс работы главного потока при ×4 CPU; стало ~0 и ~7 — как у арены в покое.
// Первый такт отсчёта — как раньше: за 0,45 с к текущему значению (в начале хода полоска поднимается из нуля),
// со второго — от него до нуля ровно к концу хода. Длительность перехода — в стиле самого элемента (в battle.css 0,45 с).
function barSet(bar, x, ms) {
  const t = `scaleX(${x.toFixed(3)})`, d = `${Math.round(ms)}ms`;
  if (bar.style.transitionDuration !== d) bar.style.transitionDuration = d;
  if (bar.style.transform !== t) bar.style.transform = t;
}
// стоять на x (0 или 1)
function barHold(bar, x) {
  if (bar._end === null && bar._x === x) return;
  if (bar._long) { // идёт долгий отсчёт к тому же нулю: без этого полоска ползла бы дальше, а не упала за 0,45 с
    const m = getComputedStyle(bar).transform;
    bar.style.transitionDuration = '0s';
    bar.style.transform = m && m !== 'none' ? m : 'scaleX(1)';
    void bar.offsetWidth;
  }
  bar._end = null; bar._long = false; bar._x = x;
  barSet(bar, x, 450);
}
// отсчёт до end (время игры, мс); total — длина хода
function barRun(bar, end, total) {
  const left = end - now();
  if (bar._end !== end) {
    bar._end = end; bar._long = false; bar._x = null; bar._t0 = performance.now();
    barSet(bar, Math.max(0, Math.min(1, left / total)), 450);
  } else if (!bar._long && performance.now() - bar._t0 >= 430) { // tickTimer зовёт и перерисовка боя — ждём, пока полоска доедет
    bar._long = true;
    barSet(bar, 0, Math.max(0, left));
  }
}

// последние 10 секунд хода — числом на кнопке «Завершить ход», кнопка краснеет (второй разбор боя, п. 4)
function endSec(ms) {
  const el = $('#endsec');
  if (!el) return;
  const s = ms > 0 && ms <= 10000 ? String(Math.ceil(ms / 1000)) : '';
  if (el.textContent !== s) { el.textContent = s; el.parentElement?.classList.toggle('hurry', !!s); }
}
function tickTimer(advance = false) {
  const b = S.battle;
  const bar = $('#timerbar');
  if (!b || !bar) return;
  const st = b.state;
  const total = b.turnSeconds * 1000;
  // зритель: полоска — время того, чей ход; сам он не ходит и автоход за него не делается
  if (b.watch) { if (st.status === 'active' && !S.animating) barRun(bar, b.turnStartedAt + total, total); else barHold(bar, 0); endSec(0); return; }
  // живой бой: пока ходит соперник, полоска показывает его время (сам ход за него, если что, сделает сервер);
  // в бою 2 на 2 — и пока напарник доделывает общий ход
  if (b.pvp && st.status === 'active' && (st.active === 'B' || duoDone(st)) && !S.animating) { barRun(bar, b.turnStartedAt + total, total); endSec(0); return; }
  if (st.status !== 'active' || st.active !== 'A' || S.animating) { barHold(bar, 0); endSec(0); return; }
  // в живом бою время идёт и на сервере — открытое окно его не останавливает
  if (!b.pvp && (tut.isBlocking() || document.hidden || $('#overlay .sheet'))) {
    b.turnStartedAt = now();
    barHold(bar, 1);
    endSec(0);
    return;
  }
  const left = b.turnStartedAt + total - now();
  barRun(bar, b.turnStartedAt + total, total);
  endSec(left);
  if (!advance) return;
  if (S.autoBattle) { act({ type: 'auto' }); return; }
  if (left <= 0 && !S.autoSent) {
    S.autoSent = true;
    toast($t('Время хода вышло — ход сделан автоматически'));
    act(S.me?.autoBattle ? { type: 'auto' } : { type: 'auto', plain: true });
  }
}

async function act(action) {
  let b = S.battle;
  if (!b || b.watch || S.animating || S.demo) return; // в просмотре анимаций и зрителю на сервер ничего не уходит
  S.animating = true;
  haptic();
  // Живой бой: опрос событий уже в пути (в бою 2 на 2 он идёт и в общий ход — это ходы напарника) — дожидаемся его,
  // иначе одни и те же события пришли бы дважды: в его ответе и в ответе на этот ход.
  if (b.pvp && S.pvpP) {
    await S.pvpP;
    if (S.battle?.id !== b.id) return;
    if (S.battle.result) { S.animating = false; return; }
    b = S.battle;
    S.animating = true;
  }
  let data;
  try {
    // живой бой: с номера последнего увиденного события — в ответе и то, что успел сделать таймер сервера
    data = await api('battle/act', { battleId: b.id, action, ...(b.pvp ? { since: b.seq ?? 0 } : {}) });
  } catch {
    if (S.battle !== b) return;
    S.autoBattle = false;
    S.animating = false;
    S.giveUp = false; // сдача, нажатая во время этого запроса, — нажать заново
    renderBattle();
    return;
  }
  if (S.battle !== b) return;
  S.sel = null; S.mode = null;
  // сервер сам доиграл пропущенные ходы (предел хода вышел, arena.js catchUpSolo) — этот запрос уже не применён
  if (data.timeout) toast(timeoutText(data.timeout));
  if (!(await playEvents(data.events, data))) return;
  S.autoSent = false;
  if (action.type === 'attack' || action.type === 'skill' || action.type === 'ability') tut.emit('attacked');
  if (data.result) showResult(data.result);
}

// Бой, брошенный надолго: сервер доиграл пропущенные ходы автоходом (BATTLE.serverGraceSeconds) — сказать и, если он
// на этом закончился, сразу показать итог
const timeoutText = (n) => (n > 1 ? $t('Тебя долго не было — пропущенные ходы сделаны автоматически') : $t('Время хода вышло — ход сделан автоматически'));
function resumedEnd(b) {
  if (!b?.timeout) return;
  toast(timeoutText(b.timeout));
  if (b.result) showResult(b.result);
}

function unitName(st, side, i) { return st.sides[side].units[i]?.name || ''; }

// Карточка тянки: способности второй и третьей ячеек — плашками под навыком роли. Открытая — уровень на грани, цена и
// перезарядка; закрытая — замок и с какого уровня откроется; остров игрока ниже нужного — строкой «на арене — с …»
const abSheetHead = (c) => (AB()?.of?.[c.role]?.[c.rarity] ? `<div class="ux-abh"><i></i>${$t('Способности')}<small>${$t('3 ячейки')}</small></div>` : '');
function abSheetHtml(c, level) {
  const R = AB(), ids = R?.of?.[c.role]?.[c.rarity];
  if (!ids) return '';
  const isl = S.me?.island?.index ?? 0;
  return ids.map((id, k) => {
    const A = R.list[id];
    if (!A) return '';
    const open = level >= R.levels[k], here = isl >= R.islands[k];
    const meta = !open ? $t('откроется на {0} уровне', R.levels[k])
      : `${A.cost ? `${$t('{0} Вдохн.', A.cost)}` : $t('бесплатно')} · ${A.once ? $t('раз за бой') : `${$t('перезарядка {0} х.', A.cd)}`}`;
    return `<div class="skill sk2 ux-cellp${open ? '' : ' ux-lock'}"><i class="sk-ic ux-lvb">${open ? `<b>${R.levels[k]}</b>` : ICON_LOCK}</i><div><b>${esc(A.name)}<span>${meta}</span></b>${esc(A.text)}.${open && !here && R.from?.[k] ? `<em class="ux-isl">${$t('На арене работает {0}', R.from[k])}</em>` : ''}</div></div>`;
  }).join('');
}

// Проигрываем события по одному на «теневой» копии состояния, потом ставим итоговое.
// У события может быть эффект (public/battle-fx.js) — он возвращает, сколько длится; изменения Харизмы,
// щита и Смущения применяются в момент попадания (pending), а не раньше.
async function playEvents(events, finalData) {
  if (!S.battle || !S.shadow) return false; // боя уже нет (закрыли) — проигрывать не на чем
  S.animating = true;
  // последний удар боя, который отправил соперницу или тебя с подиума, — с приближением
  const finIdx = ['ko', 'queen'].includes(finalData?.result?.reason) ? events.findLastIndex((x) => x.t === 'attack' || x.t === 'hit' || x.t === 'qhit' || x.t === 'abhit') : -1;
  S.fast = !!S.giveUp; // сдача уже нажата — показ доигрывается быстро
  const battle = S.battle;
  const sh = S.shadow;
  const R = S.roster;
  let caster = null; // кто применил навык — от неё летит лечение
  let qKind = null; // приём королевы, чьи удары (qhit) идут следом
  // способность, чьи события идут следом (удары abhit, щиты, Смущение, сон…): по ней выбирается их анимация
  // (battle-abilities.js). Сбрасывается обычным действием и сменой хода.
  let abCtx = null;
  // «Отражение»: удар вернулся — следом идёт abhit от Иконы, и летит он тем же, чем били
  let refl = null;
  // событие-следствие способности в её манере (battle-abilities.js EV): лечение, щит, Смущение, сон… make() — что
  // передать анимации; вернула null — играется обычный эффект
  const follow = (type, make) => {
    const ctx = abCtx;
    if (!ctx || !abx.hasEv(ctx.id, type, ctx.card)) return null;
    const n = (ctx.ev[type] = (ctx.ev[type] || 0) + 1);
    const more = ctx.next.filter((x) => x.t === type).length > n;
    return (onImpact) => abx.abEvent(ctx.id, type, { ...make(), card: ctx.card, onImpact, n: n - 1, more });
  };
  // Бой 2 на 2: Вдохновение у каждого игрока стороны своё (sh.duo.en), шкала внизу — моя: точки летят из неё только
  // когда ходит моя тянка. o — место хозяина карты (u.o), в остальных боях его нет.
  const seat = battle.duo?.seat ?? 0;
  const enOf = (s, o = 0) => (sh.duo ? sh.duo.en[s][o] : sh.energy[s]);
  const pay = (s, o = 0, n = 1) => { sh.energy[s] -= n; if (sh.duo) sh.duo.en[s][o] -= n; };
  const pipsOf = (from, to, s, o = 0) => (sh.duo && (s !== 'A' || o !== seat) ? [] : pipEls(from, to, s));
  const nickOf = (s, o) => (s === 'A' ? battle.duo?.mates : battle.duo?.foes)?.[o]?.nick || '';
  for (const [ei, e] of events.entries()) {
    if (S.battle !== battle) return false;
    if ((e.t === 'attack' || e.t === 'hit' || (e.t === 'abhit' && !e.ff)) && e.s === 'A' && e.dmg) { S.dmgBy ||= {}; S.dmgBy[e.a] = (S.dmgBy[e.a] || 0) + e.dmg - (e.abs || 0); }
    // лечение — той, что применила навык (от неё и летит лечение), отражённое щитом — той, на ком щит (щит Иконы — на ней самой)
    if (e.t === 'heal' && e.s === 'A' && e.amt) { const by = caster && caster.s === 'A' ? caster.a : e.ti; S.healBy ||= {}; S.healBy[by] = (S.healBy[by] || 0) + e.amt; }
    if ((e.t === 'attack' || e.t === 'hit' || e.t === 'abhit') && e.d === 'A' && e.abs) { S.blockBy ||= {}; S.blockBy[e.ti] = (S.blockBy[e.ti] || 0) + e.abs; }
    S.caption = '';
    let effect = null;
    let pending = null;
    let delay = 380;
    if (e.t === 'turn' || e.t === 'attack' || e.t === 'hit' || e.t === 'skill' || e.t === 'endturn' || e.t === 'queen' || e.t === 'qhit') abCtx = null;
    abyss.track(e, sh); // Бездна: ходы главаря и твои — для «через N» на полосе приёмов
    switch (e.t) {
      // Бездна: приём главаря (public/abyss.js cbEvent — подпись, что поменять в показе и эффект у карты главаря)
      case 'cb': {
        const r = abyss.cbEvent(e, sh, { unitEl, bfx });
        if (r.caption) S.caption = r.caption;
        pending = r.pending; effect = r.effect; delay = r.delay;
        break;
      }
      case 'turn': {
        sh.turn = e.n; sh.active = e.s; sh.energy[e.s] = e.energy;
        // счётчик её приёма; в Бездне при живых стражах (без Ярости) он стоит — abyss.calm, как guardPhase на сервере (поправки
        // на Ярость, начатую или кончившуюся в этот же ход, — в abyss.cbEvent)
        if (sh.trial && e.s === 'B' && sh.sides.B.units[sh.trial.queen]?.alive && !abyss.calm(sh)) sh.trial.qTurns += 1;
        const keep = !!sh.abyss && e.s === 'A'; // Бездна: щит твоей тянки держится, пока его не пробьют (startTurn на сервере)
        const domeOff = []; // у кого вышел срок «Купола»: грани осыпаются
        let domeBy = ''; // чей был купол (id карты): у каноничного приёма Mythic своя концовка
        for (const u of sh.sides[e.s].units) {
          u.acted = false; u.taunt = false; if (u.cd > 0) u.cd--;
          if (u.shieldHold > 0) u.shieldHold -= 1; else if (!(keep && u.shield > 0)) { u.shield = 0; if (u.dome) { if (typeof u.dome === 'string') domeBy = u.dome; delete u.dome; domeOff.push(u.i); } } // «Купол» держится дольше хода
          // способности: перезарядка и то, что держится до своего следующего хода (как startTurn на сервере)
          if (u.acd) { if (u.acd[0] > 0) u.acd[0]--; if (u.acd[1] > 0) u.acd[1]--; }
          u.last = null; delete u.reflect; delete u.mirror; delete u.guard;
          if (u.thorns > 0 && --u.thorns === 0) delete u.thorns;
          if (u.ovation > 0 && --u.ovation === 0) { delete u.ovation; delete u.ovationLeft; }
        }
        // 2 на 2: Вдохновение — каждому игроку стороны; у кого не осталось тянок, тот «готов» сразу (как на сервере)
        const two = !!sh.duo;
        if (two && e.en) { sh.duo.en[e.s] = e.en.slice(); sh.duo.ready[e.s] = [0, 1].map((o) => !sh.sides[e.s].units.some((u) => (u.o || 0) === o && u.alive)); }
        const mineText = two ? $t('Ваш ход') : $t('Твой ход'), oppText = two ? $t('Ход соперников') : $t('Ход соперника');
        S.caption = e.s === 'A' ? (e.secondWind ? $t('Твой ход · Второе дыхание: +1 Вдохновение') : mineText) : `${oppText}…`;
        const mine = e.s === 'A';
        const gain = two ? (e.en?.[seat] ?? 0) : e.energy;
        // второе дыхание и накал — второй строкой в баннере хода (подпись под баннером на это время прячется)
        const hp = heatPct(sh, e.n);
        const wind = mine && e.secondWind;
        const sub = wind && hp ? `${$t('второе дыхание +1 · накал +{0}%', hp)}` : wind ? $t('второе дыхание: +1 Вдохновение') : hp ? `${$t('накал: урон +{0}%', hp)}` : '';
        effect = () => { bfx.turn(mine ? mineText : oppText, mine, sub); if (mine) bfx.energyGain(pipEls(0, gain, 'A').reverse()); if (domeOff.length) abx.abDomeEnd(domeOff.map((i) => unitEl(e.s, i)), domeBy); return 0; };
        delay = 650;
        break;
      }
      case 'skill': {
        const u = sh.sides[e.s].units[e.a];
        const cost = e.free ? 0 : skillCostOf(u, e.s); // free — повтор по «На бис»: без платы и перезарядки
        const before = enOf(e.s, u.o);
        if (!e.free) { u.acted = !u.starhour; u.cd = R.skills[e.role].cd; }
        pay(e.s, u.o, cost);
        // второй разбор боя, п. 5: название навыка — не строкой «Имя: «Навык»» посреди экрана, а подписью у самой карты
        // (имя мелко, навык крупно); у Mythic и Legendary его и так показывает вставка во весь экран
        S.caption = '';
        caster = { s: e.s, a: e.a };
        effect = () => {
          const el = unitEl(e.s, e.a);
          if (u.starhour) abx.abFlash('starhour', el); // «Звёздный час»: кайма вспыхивает перед каждым её действием
          if (e.free) abx.abEcho(el); // повтор по «На бис»: от карты расходится её двойник
          // Mythic и Legendary — сначала вставка во весь экран: героиня крупно, имя и навык (bfx.cutIn)
          const c = S.CARDS[u.id];
          // злодей со своими ударами (battle-own.js BOSS, Тарталья): вставка в его цветах, замах навыка — его сценой
          const boss = abx.bossHas(u.id, 'skill'), look = boss ? abx.bossLook(u.id, 'skill') : null;
          const cut = c && (c.rarity === 'mythic' || c.rarity === 'legendary')
            ? bfx.cutIn({ rarity: c.rarity, art: artSrc(c, true), name: esc(u.name), skill: esc(e.name), side: e.s, look }) : 0;
          if (!cut) bfx.skillTag(el, esc(u.name), esc(e.name), e.s === 'A');
          const t = bfx.orbs(cost, el, { fromEls: pipsOf(before - cost, before, e.s, u.o), side: e.s });
          if (boss) return abx.bossPlay(u.id, 'skill', { att: () => unitEl(e.s, e.a), delay: Math.max(t, cut - (look ? 300 : 140)) });
          return bfx.cast(e.role, el, Math.max(t, cut - 140));
        };
        delay = 300;
        break;
      }
      case 'attack':
      case 'hit': {
        const att = sh.sides[e.s].units[e.a];
        const def = sh.sides[e.d].units[e.ti];
        const before = enOf(e.s, att.o);
        // free — повтор по «На бис»; mirror — половина удара, прошедшая сквозь Зеркальный доспех Бездны: плату взял reflect
        const paid = e.t === 'attack' && !e.free && !e.mirror;
        if (paid) { att.acted = !att.starhour; pay(e.s, att.o, 1); }
        pending = () => { if (e.bar) def.barrier = Math.max(0, (def.barrier || 0) - e.bar); def.shield = Math.max(0, def.shield - (e.abs - (e.bar || 0))); if (e.abs > (e.bar || 0) && !def.shield) delete def.dome; def.hp = e.hp; };
        if (e.mirror) { // выпад и возврат уже показали reflect и abhit — здесь только урон по цели (06.12.2026, пункт 1а)
          S.caption = '';
          effect = (onImpact) => { onImpact(); const el = unitEl(e.d, e.ti) || miniEl(e.d, e.ti); if (el) bfx.number(el, `−${e.dmg}`, 'dmg'); return 380; };
          delay = 300;
          break;
        }
        // п. 5: строки «Карин → Акане · удачный стиль» посреди экрана больше нет: кто кого бьёт, показывает сам удар,
        // а удачный или неудачный стиль — наклейка у цифры урона, как «Ослепительно!» (battle-fx.js, impact)
        S.caption = '';
        if (e.crit) botTaunt(e.s === 'A' ? 'myCrit' : 'botCrit');
        const final = ei === finIdx;
        const dmg = `−${e.dmg}`;
        // следы способностей отзываются на действие: кайма «Звёздного часа» вспыхивает, на повторе по «На бис» расходится
        // двойник, наклейка-мишень вспыхивает, когда по отмеченной попали
        const cue = (el) => { if (att.starhour) abx.abFlash('starhour', el); if (e.free) abx.abEcho(el); };
        const marked = def.mark > 0, hitCue = (onImpact) => () => { onImpact(); if (marked) abx.abFlash('mark', unitEl(e.d, e.ti)); };
        // злодей со своими ударами (battle-own.js BOSS): удар — его сценой (по помеченной «Отливом» — своей), удар навыка — тоже
        const bossKind = e.t === 'attack' ? (def.riptide ? 'slash' : 'attack') : 'hit';
        if (abx.bossHas(att.id, bossKind)) {
          effect = (onImpact) => {
            const t = paid ? bfx.orbs(1, unitEl(e.s, e.a), { fromEls: pipsOf(before - 1, before, e.s, att.o), side: e.s }) : 0;
            cue(unitEl(e.s, e.a));
            return abx.bossPlay(att.id, bossKind, { att: () => unitEl(e.s, e.a), def: () => unitEl(e.d, e.ti), crit: e.crit, adv: e.adv || 0, final, dmg, onImpact: hitCue(onImpact), delay: t });
          };
        } else if (e.t === 'attack') {
          effect = (onImpact) => {
            const t = paid ? bfx.orbs(1, unitEl(e.s, e.a), { fromEls: pipsOf(before - 1, before, e.s, att.o), side: e.s }) : 0;
            cue(unitEl(e.s, e.a));
            return bfx.attack(() => unitEl(e.s, e.a), () => unitEl(e.d, e.ti), { style: att.style, crit: e.crit, adv: e.adv || 0, final, dmg, side: e.s, onImpact: hitCue(onImpact), delay: t });
          };
        } else {
          effect = (onImpact) => bfx.skillHit(att.role, unitEl(e.s, e.a), unitEl(e.d, e.ti), { crit: e.crit, adv: e.adv || 0, final, dmg, onImpact: hitCue(onImpact) });
        }
        delay = 500;
        break;
      }
      case 'stun': {
        const t = sh.sides[e.d].units[e.ti];
        pending = () => { t.emb = true; };
        const own = follow('stun', () => ({ to: unitEl(e.d, e.ti) })); // «Скандал», «Бунт» — в их манере
        // Смущение от навыка злодея-Бунтарки — его сценой (battle-bosses.js: томоэ Итачи, кольцо проклятия Аки, галактика Гароу)
        const by = sh.sides[e.s]?.units[e.a];
        if (!own && by && abx.bossHas(by.id, 'stun')) {
          effect = (onImpact) => abx.bossPlay(by.id, 'stun', { att: () => unitEl(e.s, e.a), def: () => unitEl(e.d, e.ti), onImpact });
          break;
        }
        effect = (onImpact) => (own ? own(onImpact) : null) ?? bfx.stun(unitEl(e.d, e.ti), { onImpact });
        if (own) delay = 0;
        break;
      }
      case 'taunt': {
        const u = sh.sides[e.s].units[e.a];
        pending = () => { u.taunt = true; u.shield = e.shield; };
        // провокация от способности («Шипы»): щит уже показала её анимация — здесь только «взгляды» и число
        const bare = !!(abCtx && abCtx.s === e.s && abCtx.a === e.a && abx.has(abCtx.id));
        const shield = e.shield > 0 ? `${$t('Щит +{0}', e.shield)}` : '';
        // щит злодея-Иконы — его сценой (battle-bosses.js: хрустальный щит Айзена, кокон Музана, вихрь тьмы Зерефа)
        if (!bare && abx.bossHas(u.id, 'taunt')) {
          effect = (onImpact) => abx.bossPlay(u.id, 'taunt', { att: () => unitEl(e.s, e.a), foes: () => fieldEls(e.s === 'A' ? 'B' : 'A'), shield, onImpact });
          break;
        }
        effect = (onImpact) => bfx.taunt(unitEl(e.s, e.a), fieldEls(e.s === 'A' ? 'B' : 'A'), { shield, onImpact, bare });
        break;
      }
      case 'heal': {
        const t = sh.sides[e.s].units[e.ti];
        // лечение навыком и способностью снимает яд; тик регенерации (regen) — нет, зато тратит её ход
        pending = () => { t.hp = e.hp; if (e.cleared) t.emb = false; if (!e.regen) delete t.poison; else if (t.regen > 0 && --t.regen === 0) delete t.regen; };
        const from = !e.regen && !e.thirst && caster && caster.s === e.s ? caster.a : e.ti;
        if (e.thirst) S.caption = $t('Жажда: {0} лечится на {1}', t.name, e.amt);
        // тик регенерации — росток качается; лечение способностью — в её манере («Вампиризм» несёт его от той, кого ударил)
        const own = e.regen ? null : follow('heal', () => ({ to: unitEl(e.s, e.ti), amt: `+${e.amt}`, val: e.amt, last: abCtx?.last ? unitEl(abCtx.last.d, abCtx.last.ti) : null }));
        effect = (onImpact) => (e.regen ? abx.abTick('regen', unitEl(e.s, e.ti), { dmg: `+${e.amt}`, onImpact })
          : (own ? own(onImpact) : null) ?? bfx.heal(unitEl(e.s, from), unitEl(e.s, e.ti), { amt: `+${e.amt}`, onImpact }));
        if (own) delay = 0;
        break;
      }
      // Испытание: приём королевы — вставка во весь экран, потом его действие; удары приёма — qhit
      case 'queen': {
        const q = sh.sides.B.units[e.a];
        const c = S.CARDS[q.id];
        const qc = c ? { ...c, art: artOf(c, q.alt) } : c;
        const cut = (look = null) => (qc ? bfx.cutIn({ rarity: c.rarity === 'mythic' ? 'mythic' : 'legendary', art: artSrc(qc, true), name: esc(q.name), skill: esc(e.name), side: 'B', look }) : 0);
        const qEl = () => unitEl('B', e.a);
        if (e.skipped) { // Смущение у королевы: минус одно действие, а если сейчас её приём — он сорван
          if (e.energy !== undefined) pending = () => { sh.energy.B = e.energy; };
          S.caption = e.due ? `${$t('{0} в Смущении — «{1}» сорван', q.name, e.name)}` : `${$t('{0} в Смущении — минус одно действие', q.name)}`;
          effect = (onImpact) => { onImpact(); bfx.number(qEl(), e.due ? $t('приём сорван') : $t('−1 действие'), 'info'); };
          delay = 900;
          break;
        }
        S.caption = `${q.name}: «${e.name}»`;
        qKind = e.kind; // удары следом (qhit) — этим приёмом
        // сначала вставка, потом сам приём (bfx.queenMove — у каждой королевы свой, со своим звуком)
        const opts = {};
        if (e.kind === 'heal') {
          pending = () => { q.hp = e.hp; };
          opts.amt = `+${e.amt}`;
        } else if (e.kind === 'crows') {
          const t = sh.sides.A.units[e.ti];
          pending = () => { t.emb = true; };
        } else if (e.kind === 'drain') {
          pending = () => { sh.energy.A = e.energy; };
          S.caption = `${$t('{0}: «{1}» · −{2} Вдохновение', q.name, e.name, e.took)}`;
          opts.took = e.took;
        } else if (e.kind === 'armor') {
          pending = () => { q.style = e.style; };
          S.caption = `${$t('{0}: «{1}» · теперь {2}', q.name, e.name, R.styles[e.style].label)}`;
          opts.style = e.style; opts.label = R.styles[e.style].label;
        } else if (e.kind === 'surge') {
          pending = () => { sh.energy.B = e.energy; };
          S.caption = `${$t('{0}: «{1}» · +{2} Вдохновения', q.name, e.name, e.add)}`;
          opts.add = e.add;
        // ---- боссы-злодеи (09.11.2026); удары их приёмов по тянкам — следом событиями qhit
        } else if (e.kind === 'tsukuyomi') {
          const t = sh.sides.A.units[e.ti];
          pending = () => { t.emb = true; };
          S.caption = `${$t('{0}: «{1}» · {2} в Смущении', q.name, e.name, t.name)}`;
        } else if (e.kind === 'mirage') {
          pending = () => { q.mirage = true; };
          S.caption = `${$t('{0}: «{1}» · следующий удар уйдёт в морок', q.name, e.name)}`;
        } else if (e.kind === 'regen') {
          pending = () => { q.hp = e.hp; };
          opts.amt = `+${e.amt}`;
          opts.low = !!e.low;
        } else if (e.kind === 'adapt') {
          pending = () => { q.resist = e.style; };
          S.caption = `${$t('{0}: «{1}» · {2} бьют его слабее', q.name, e.name, STYLE_MANY[e.style] || '')}`;
          opts.style = e.style; opts.label = `${STYLE_MANY[e.style] || ''} −${Math.round((sh.trial?.move?.cut || 0) * 100)}%`;
        } else if (e.kind === 'cage') {
          opts.lvl = e.lvl || 1;
          // «клетка» — у Дофламинго; у Грея (рейд) тот же приём — ледяные копья
          if (e.lvl > 1) S.caption = q.id === 'gray' ? `${$t('{0}: «{1}» · копья всё крепче', q.name, e.name)}` : `${$t('{0}: «{1}» · клетка сжимается', q.name, e.name)}`;
        } else if (e.kind === 'death' && e.exec) {
          S.caption = `${$t('{0}: «{1}» · {2} не выдержит', q.name, e.name, sh.sides.A.units[e.ti].name)}`;
        } else if (e.kind === 'rumbling' && e.bench?.length) {
          S.caption = `${$t('{0}: «{1}» · достаёт и запас', q.name, e.name)}`;
        } else if (e.kind === 'gun') {
          opts.shots = e.shots?.length || 5;
        } else if (e.kind === 'riptide') { // Тарталья: метка одна — новая снимает прежнюю
          const t = sh.sides.A.units[e.ti];
          pending = () => { for (const x of sh.sides.A.units) delete x.riptide; t.riptide = 1; };
          S.caption = `${$t('{0}: «{1}» · {2} под меткой', q.name, e.name, t.name)}`;
        }
        // злодей со своим приёмом (battle-own.js, battle-bosses.js — BOSS): вставка в его цветах, сам приём — его сценой;
        // цели (клетка, гробница, гул земли — и запас), сколько выстрелов, добивание — ему же
        if (abx.bossHas(q.id, e.kind)) {
          effect = (onImpact) => {
            const look = abx.bossLook(q.id, e.kind), t = Math.max(0, cut(look) - (look ? 300 : 120));
            return abx.bossPlay(q.id, e.kind, { ...opts, att: qEl, def: () => (e.ti !== undefined ? unitEl('A', e.ti) : null),
              targets: () => (e.targets || []).map((i) => unitEl('A', i)).filter(Boolean), bench: () => (e.bench || []).map((i) => miniEl('A', i)).filter(Boolean),
              exec: !!e.exec, onImpact, delay: t });
          };
          delay = 700;
          break;
        }
        effect = (onImpact) => {
          const t = Math.max(0, cut() - 120);
          setTimeout(() => {
            if (S.battle !== battle) return;
            // цель и точки Вдохновения ищутся в момент приёма: за время вставки бой мог перерисоваться
            if (e.kind === 'crows' || e.kind === 'tsukuyomi' || e.kind === 'riptide') opts.target = unitEl('A', e.ti);
            if (e.kind === 'cage' || e.kind === 'shrine') opts.targets = (e.targets || []).map((i) => unitEl('A', i)).filter(Boolean);
            if (e.kind === 'drain') opts.pips = pipEls(e.energy, e.energy + e.took, 'A');
            bfx.queenMove(e.kind, qEl(), { ...opts, onImpact });
          }, t);
          return t + (bfx.QUEEN_MS[e.kind] || 600);
        };
        delay = 700;
        break;
      }
      case 'qhit': {
        const att = sh.sides[e.s].units[e.a];
        const def = sh.sides[e.d].units[e.ti];
        pending = () => { if (e.bar) def.barrier = Math.max(0, (def.barrier || 0) - e.bar); def.shield = Math.max(0, def.shield - (e.abs - (e.bar || 0))); if (e.abs > (e.bar || 0) && !def.shield) delete def.dome; def.hp = e.hp; };
        S.caption = e.exec ? `${$t('{0} добивает: {1}', att.name, def.name)}` : '';
        const final = ei === finIdx;
        // «Гул земли» бьёт и по запасу — там карта маленькая (.mini); волна «Отлива» (rip) идёт от помеченной, по которой ударил
        // босс (упала — от самого босса)
        const rip = e.rip !== undefined;
        const from = () => (rip && unitEl('A', e.rip)) || unitEl(e.s, e.a);
        // у злодея со своим приёмом и удары приёма — его (battle-bosses.js qhit: нить, разрезы, трещина, пуля, сфера)
        const own = rip ? (abx.bossHas(att.id, 'rip') ? 'rip' : null) : abx.bossHas(att.id, 'qhit') ? 'qhit' : null;
        effect = (onImpact) => (own
          ? abx.bossPlay(att.id, own, { att: from, def: () => unitEl(e.d, e.ti) || miniEl(e.d, e.ti), crit: e.crit, final, dmg: `−${e.dmg}`, exec: !!e.exec, onImpact })
          : bfx.queenHit(rip ? 'riptide' : qKind, from(), unitEl(e.d, e.ti) || miniEl(e.d, e.ti), { crit: e.crit, final, dmg: `−${e.dmg}`, exec: !!e.exec, onImpact }));
        delay = rip ? 160 : qKind === 'gun' ? 200 : 420;
        break;
      }
      // Морок Айзена: удар ушёл в пустоту — урона нет, иллюзия разбита (сервер шлёт mirage вместо attack / hit)
      case 'mirage': {
        const att = sh.sides[e.s].units[e.a];
        const def = sh.sides[e.d].units[e.ti];
        const before = enOf(e.s, att.o);
        if (e.via === 'attack' && !e.free) { att.acted = !att.starhour; pay(e.s, att.o, 1); }
        pending = () => { def.mirage = false; };
        S.caption = `${$t('{0} → {1} · удар ушёл в морок', att.name, def.name)}`;
        effect = (onImpact) => {
          const t = e.via === 'attack' && !e.free ? bfx.orbs(1, unitEl(e.s, e.a), { fromEls: pipsOf(before - 1, before, e.s, att.o), side: e.s }) : 0;
          // у Айзена со своей сценой иллюзия разбивается ею (battle-bosses.js shatter): трещина по его карте и осколки
          const own = abx.bossHas(def.id, 'shatter') ? (onHit) => abx.bossPlay(def.id, 'shatter', { att: () => unitEl(e.d, e.ti), def: () => unitEl(e.s, e.a), onImpact: onHit }) : null;
          return bfx.mirage(() => unitEl(e.s, e.a), () => unitEl(e.d, e.ti), { style: att.style, role: e.via === 'hit' ? att.role : null, side: e.s, onImpact, delay: t, own });
        };
        delay = 500;
        break;
      }
      case 'rest': sh.sides[e.s].units[e.u].hp = e.hp; delay = 0; break;
      // Комплимент Музы вдохновляет: +Вдохновение команде (у соперницы — только подпись, её шкалы не видно)
      case 'inspire': {
        const o = sh.sides[e.s].units[e.a]?.o || 0; // 2 на 2: Вдохновение — тому, чья Муза
        const before = enOf(e.s, o);
        sh.energy[e.s] = e.energy;
        if (sh.duo && e.en) sh.duo.en[e.s] = e.en.slice();
        const after = enOf(e.s, o);
        // «Овации»: по Иконе ударили — ей достаётся Вдохновение: кристалл летит из её карты в шкалу, звёздочка на рамке гаснет
        const ov = sh.sides[e.s].units[e.a], byOv = !!ov && ov.ovation > 0 && ov.ovationLeft > 0 && !(abCtx && abCtx.s === e.s && abCtx.a === e.a);
        // «Кража» и «Заначка» не вдохновляют, а берут себе
        S.caption = byOv ? `${$t('Овации: +{0} Вдохновение', e.n)}` : abCtx && (abCtx.id === 'steal' || abCtx.id === 'stash') ? `${$t('{0}: +{1} Вдохновение', unitName(sh, e.s, e.a), e.n)}` : `${$t('{0} вдохновляет: +{1} Вдохновение', unitName(sh, e.s, e.a), e.n)}`;
        if (byOv) pending = () => { ov.ovationLeft -= 1; };
        effect = (onImpact) => {
          const lit = () => bfx.energyGain(pipsOf(before, after, e.s, o).reverse());
          if (!byOv) { lit(); return 0; }
          const d = abx.abOvation(unitEl(e.s, e.a), e.s === 'A' ? pipsOf(before, after, e.s, o)[0] || $('#battle .energy') : $('#battle .b-top .opp'), { onImpact });
          setTimeout(lit, d);
          return d;
        };
        delay = 420;
        break;
      }
      case 'ko': {
        const shot = bfx.capture(unitEl(e.s, e.u) || miniEl(e.s, e.u));
        const S2 = sh.sides[e.s];
        const u = S2.units[e.u];
        u.alive = false; u.hp = 0; u.shield = 0; u.taunt = false;
        clearSt(u);
        const slot = S2.field.indexOf(e.u);
        if (slot >= 0) S2.field[slot] = null;
        else S2.reserve = S2.reserve.filter((i) => i !== e.u); // выбита в запасе («Снайпер»)
        S.caption = u.queen ? (S.CARDS[u.id]?.boss ? `${$t('{0} повержен!', u.name)}` : $t('Корона твоя!')) : `${$t('{0} уходит с подиума', u.name)}`;
        effect = () => bfx.ko(shot);
        botTaunt(e.s === 'A' ? 'myKo' : 'botKo');
        delay = 700;
        break;
      }
      case 'enter': {
        const S2 = sh.sides[e.s];
        S2.field[e.slot] = e.u;
        S2.reserve = S2.reserve.filter((i) => i !== e.u);
        S2.units[e.u].acted = true;
        S.caption = `${$t('На подиум выходит {0}', S2.units[e.u].name)}`;
        effect = () => bfx.enter(unitEl(e.s, e.u));
        break;
      }
      case 'swap': {
        const S2 = sh.sides[e.s];
        const shot = bfx.capture(unitEl(e.s, e.out));
        const out = S2.units[e.out], o = out.o || 0;
        const before = enOf(e.s, o);
        S2.field[e.slot] = e.in;
        S2.reserve = S2.reserve.map((i) => (i === e.in ? e.out : i));
        out.emb = false; out.taunt = false;
        clearSt(out); // уход в запас снимает состояния
        // kick — «Долой с подиума»: соперницу увели в запас, Вдохновение за это не платят, вышедшая ходит как обычно
        if (e.kick) { out.shield = 0; S.caption = `${$t('{0} уходит в запас, выходит {1}', out.name, S2.units[e.in].name)}`; } else {
          S2.units[e.in].acted = true;
          pay(e.s, o, 1);
          S.caption = `${$t('Замена: {0} вместо {1}', S2.units[e.in].name, out.name)}`;
        }
        // «Долой с подиума»: карту утаскивает крюк (battle-abilities.js) — вместо обычной замены
        const own = e.kick ? follow('swap', () => ({ shot, to: unitEl(e.s, e.in), mini: miniEl(e.s, e.out) })) : null;
        effect = () => {
          const el = unitEl(e.s, e.in);
          const d = own ? own(null) : null;
          if (d !== null) return d;
          const t = e.kick ? 0 : bfx.orbs(1, el, { fromEls: pipsOf(before - 1, before, e.s, o), side: e.s });
          return Math.max(t, bfx.swap(shot, el));
        };
        break;
      }
      case 'endturn': {
        // конец хода стороны: Смущение проходит, сон и похищение — на ход меньше, ослепление и «Звёздный час» кончаются,
        // «Мишени», которые она ставила, — на ход меньше (как endEffects на сервере)
        const back = []; // похищенные возвращаются на подиум
        for (const u of sh.sides[e.s].units) {
          u.emb = false;
          if (u.sleep > 0 && --u.sleep === 0) delete u.sleep;
          // последний ход похищения: силуэт стоит, пока его не накроет занавес (abReturn), — снимается в pending
          if (u.away > 1) u.away -= 1; else if (u.away > 0) back.push(u);
          delete u.blind; delete u.starhour;
        }
        for (const u of sh.sides[e.s === 'A' ? 'B' : 'A'].units) if (u.mark > 0 && --u.mark === 0) delete u.mark;
        delay = 0;
        if (back.length) {
          pending = () => { for (const u of back) delete u.away; };
          effect = (onImpact) => Math.max(0, ...back.map((u) => abx.abReturn(unitEl(e.s, u.i), { onImpact })));
        }
        break;
      }
      // ---- способности карт (сервер — game/abilities.js): применение, удары и то, что они вешают на карты
      case 'ability': {
        const u = sh.sides[e.s].units[e.a], A = abOf(e.id) || {};
        const cost = abCostOf(e.id, e.s), before = enOf(e.s, u.o);
        const t = e.ti !== undefined ? sh.sides[e.d].units[e.ti] : null;
        u.acted = e.id !== 'starhour';
        if (u.acd) u.acd[e.k] = A.cd || 0;
        if (A.once) (u.once ||= {})[e.id] = true;
        pay(e.s, u.o, cost);
        S.caption = `${u.name}: «${e.name}»`;
        caster = { s: e.s, a: e.a };
        const foes = sh.sides[e.s === 'A' ? 'B' : 'A'], mine = sh.sides[e.s];
        const onField = (S2) => S2.field.filter((i) => i !== null && i !== undefined).map((i) => S2.units[i]).filter((x) => x.alive);
        // что способность вешает сама (у остального — свои события следом: удар, щит, Смущение, сон…)
        pending = () => {
          // след на место ставит сама анимация способности — проявлять его заново не нужно
          if (abx.has(e.id)) for (const k of abx.DRAWS[e.id] || []) for (const s of ['A', 'B']) for (const x of sh.sides[s].units) trKnown(s, x, k);
          switch (e.id) {
            case 'poison': if (t) t.poison = A.turns; break;
            case 'plague': for (const x of onField(foes)) if (!x.away) x.poison = A.turns; break;
            case 'regen': if (t) t.regen = A.turns; break;
            case 'mark': if (t) t.mark = A.turns; break;
            case 'blind': if (t) t.blind = true; break;
            case 'thorns': u.thorns = A.turns; break;
            case 'ovation': u.ovation = A.turns; u.ovationLeft = A.max; break;
            case 'reflect': u.reflect = A.n; break;
            case 'guard': u.guard = true; break;
            case 'starhour': u.starhour = true; break;
            case 'cleanse': for (const x of onField(mine)) { delete x.mark; delete x.blind; delete x.poison; x.emb = false; } break;
            case 'dome': for (const x of onField(mine)) { x.dome = u.id || true; if (A.turns > 1) x.shieldHold = A.turns - 1; } break; // id карты — чей купол (свой след у каноничного приёма)
            case 'meteor': if (t) (sh.meteors ||= []).push({ s: e.s, slot: foes.field.indexOf(t.i) }); break;
            default: break;
          }
        };
        // события, которые идут следом за способностью (до следующего действия): по ним анимация видит вторую цель,
        // величину удара, место упавшей и рассчитывает концовку
        const next = [];
        for (let k = ei + 1; k < events.length && !['turn', 'attack', 'hit', 'skill', 'ability', 'endturn', 'queen', 'qhit', 'end'].includes(events[k].t); k++) next.push(events[k]);
        abCtx = { id: e.id, card: u.id, s: e.s, a: e.a, n: 0, ev: {}, next, last: null }; // card — у Mythic свой вид способности
        effect = (onImpact) => {
          const el = unitEl(e.s, e.a);
          if (u.starhour && e.id !== 'starhour') abx.abFlash('starhour', el); // кайма вспыхивает перед каждым её действием
          // вставка во весь экран — только у больших способностей (раз за бой или от 3 Вдохновения): иначе бой из
          // Mythic и Legendary шёл бы втрое дольше
          const c = S.CARDS[u.id];
          // у каноничного приёма Mythic (battle-own.js) вставка — в цветах героини, на табличке название приёма
          const look = c && (A.once || A.cost >= 3) ? abx.ownLook(u.id, e.id) : null;
          const cut = c && (A.once || A.cost >= 3) ? bfx.cutIn({ rarity: c.rarity === 'mythic' ? 'mythic' : 'legendary', art: artSrc(c, true), name: esc(u.name), skill: esc(e.name), side: e.s, look }) : 0;
          const orb = cost ? bfx.orbs(cost, el, { fromEls: pipsOf(before - cost, before, e.s, u.o), side: e.s }) : 0;
          // мир приёма встаёт, пока кадр вставки ещё расходится: сцена идёт одним куском
          const wait = Math.max(orb, cut - (look ? 300 : 140));
          // своя анимация способности (battle-abilities.js): элементы ищутся в момент начала — после вставки и полёта
          // Вдохновения поле могло перерисоваться
          if (abx.has(e.id)) {
            const mineCast = e.s === 'A', oth = mineCast ? 'B' : 'A';
            const pips = () => [...document.querySelectorAll('#battle .energy i')];
            return abx.abCast(e.id, () => unitEl(e.s, e.a), {
              onImpact, next, side: e.s, card: u.id,
              target: () => (t ? unitEl(e.d, e.ti) || miniEl(e.d, e.ti) : null),
              foes: () => fieldEls(oth), allies: () => fieldEls(e.s),
              // «Кража»: добыча — Вдохновение соперника (его имя вверху; когда крадут у меня — моя последняя точка),
              // летит к вору: в мою шкалу или к имени соперника
              grab: () => (mineCast ? $('#battle .b-top .opp') : pips()[Math.max(0, myEnergy(sh) - 1)] || $('#battle .energy')),
              drop: () => (mineCast ? pips()[Math.min(pips().length - 1, myEnergy(sh))] || $('#battle .energy') : $('#battle .b-top .opp')),
              plate: () => $(mineCast ? '#battle .b-top .opp' : '#battle .energy'), // у кого украли — там подпись
              el: (s, i) => unitEl(s, i) || miniEl(s, i), slot: slotEl, unit: (s, i) => sh.sides[s].units[i],
            }, wait);
          }
          const d = bfx.cast(u.role, el, wait);
          setTimeout(onImpact, wait + 260);
          return d;
        };
        delay = 300;
        break;
      }
      // удар способности: ff — бьёт тянка той же стороны, что и цель («Подстава», «Раздор»); цель бывает и в запасе («Снайпер»)
      case 'abhit': {
        const att = sh.sides[e.ff ? e.d : e.s].units[e.a];
        const def = sh.sides[e.d].units[e.ti];
        pending = () => { if (e.bar) def.barrier = Math.max(0, (def.barrier || 0) - e.bar); def.shield = Math.max(0, def.shield - (e.abs - (e.bar || 0))); if (e.abs > (e.bar || 0) && !def.shield) delete def.dome; def.hp = e.hp; };
        if (e.mirror) { // половина удара способности сквозь Зеркальный доспех Бездны: удар и возврат уже показаны — только урон
          S.caption = '';
          effect = (onImpact) => { onImpact(); const el = unitEl(e.d, e.ti) || miniEl(e.d, e.ti); if (el) bfx.number(el, `−${e.dmg}`, 'dmg'); return 380; };
          delay = 300;
          break;
        }
        // как у удара и навыка (второй разбор боя, п. 5): строки «Карин → Акане» посреди экрана нет — кто кого бьёт,
        // показывает сам удар, «Ослепительно!» — наклейка у цифры урона; остаётся только «добивает»
        S.caption = e.exec ? `${$t('{0} добивает: {1}', att?.name || '', def.name)}` : '';
        if (e.crit) botTaunt(e.s === 'A' ? 'myCrit' : 'botCrit');
        const final = ei === finIdx;
        // удар своей способности (её анимация — battle-abilities.js): та же сторона и та же тянка; у «Подставы» и
        // «Раздора» бьёт чужая (ff), у упавшего метеора бьющей нет
        const ctx = abCtx && abCtx.s === e.s && (e.ff || abCtx.a === null || abCtx.a === e.a) ? abCtx : null;
        const hitId = ctx && abx.hasHit(ctx.id, ctx.card) ? ctx.id : null;
        const nth = ctx ? ctx.n++ : 0, more = !!ctx && ctx.next.filter((x) => x.t === 'abhit').length > nth + 1;
        if (ctx) ctx.last = { d: e.d, ti: e.ti };
        // ответный удар: «Отражение» возвращает тем же, чем били; «Страж» отвечает за своих
        const back = !ctx && refl && refl.s === e.s && refl.u === e.a ? refl : null;
        if (back) refl = null;
        const guard = !ctx && !back && !e.ff && !!att?.guard;
        const marked = def.mark > 0, ratio = e.dmg / (def.maxHp || 1), shielded = def.shield > 0;
        effect = (onImpact) => {
          const from = unitEl(e.ff ? e.d : e.s, e.a), to = unitEl(e.d, e.ti) || miniEl(e.d, e.ti);
          const o = { crit: e.crit, final, dmg: `−${e.dmg}`, onImpact: () => { onImpact(); if (marked && to) abx.abFlash('mark', to); } };
          if (hitId && to) return abx.abHit(hitId, from, to, { ...o, card: ctx.card, exec: !!e.exec, n: nth, more, ratio, shielded });
          if (back && to) return abx.abReflectBack(from, to, { ...o, via: back.via, style: back.style, role: back.role });
          if (guard && to) return abx.abGuard(from, to, o);
          if (from && to && att) return bfx.skillHit(att.role, from, to, o);
          o.onImpact(); // бьющей на экране нет (метеор упавшей Звезды) — только цифра
          if (to) bfx.number(to, `−${e.dmg}`, 'dmg');
          return 420;
        };
        delay = hitId ? abx.hitGap(hitId, nth, more, ctx.card) : back || guard ? 0 : 460;
        break;
      }
      // яд в начале хода, шипы в ответ на удар, плата Харизмой за «Ва-банк» — урон без удара
      case 'poison': case 'thorns': case 'selfhit': {
        const self = e.t === 'selfhit';
        const side = self ? e.s : e.d, def = sh.sides[side].units[self ? e.u : e.ti];
        pending = () => { if (e.bar) def.barrier = Math.max(0, (def.barrier || 0) - e.bar); def.hp = e.hp; if (e.t === 'poison' && def.poison > 0 && --def.poison === 0) delete def.poison; };
        S.caption = e.t === 'poison' ? `${$t('Яд: {0} теряет {1}', def.name, e.dmg)}` : e.t === 'thorns' ? `${$t('Шипы: {0} получает {1}', def.name, e.dmg)}` : `${$t('{0} платит своей Харизмой', def.name)}`;
        const own = self ? follow('selfhit', () => ({ to: unitEl(side, def.i), amt: `−${e.dmg}` })) : null; // «Ва-банк»: число падает вниз
        effect = (onImpact) => {
          const el = unitEl(side, def.i) || miniEl(side, def.i);
          if (e.t === 'poison') return abx.abTick('poison', el, { dmg: `−${e.dmg}`, onImpact }); // капли срываются с потёков
          if (e.t === 'thorns') return abx.abReact('thorns', unitEl(e.s, e.a), el, { dmg: `−${e.dmg}`, onImpact }); // шипы делают выпад
          const d = own ? own(onImpact) : null;
          if (d !== null) return d;
          onImpact();
          bfx.number(el, `−${e.dmg}`, 'dmg');
          return 380;
        };
        delay = 400;
        break;
      }
      // «Отражение»: удар не дошёл — вернётся бьющей (следом abhit от Иконы). via — чем били: attack, hit или abhit
      // (старый сервер этого не говорит — тогда без полёта); за удар «Позировать» плата как обычно
      case 'reflect': {
        const u = sh.sides[e.s].units[e.u], att = sh.sides[e.d].units[e.ti];
        const left = (u.reflect || 1) - 1, before = att ? enOf(e.d, att.o) : 0;
        const paid = !!att && e.via === 'attack' && !e.free;
        if (paid) { att.acted = !att.starhour; pay(e.d, att.o, 1); }
        pending = () => { if (left > 0) u.reflect = left; else { delete u.reflect; delete u.mirror; } };
        // part — Зеркальный доспех Бездны вернул половину, вторая прошла (событие удара с mirror следом за возвратом)
        S.caption = e.part ? $t('{0}: доспех вернул половину удара', u.name) : `${$t('{0} отражает удар', u.name)}`;
        refl = { s: e.s, u: e.u, via: e.via, style: att?.style, role: att?.role };
        effect = (onImpact) => {
          const t = paid ? bfx.orbs(1, unitEl(e.d, e.ti), { fromEls: pipsOf(before - 1, before, e.d, att.o), side: e.d }) : 0;
          return abx.abReflect(unitEl(e.s, e.u), unitEl(e.d, e.ti), { via: e.via, style: att?.style, role: att?.role, last: left === 0, onImpact, delay: t });
        };
        delay = 280;
        break;
      }
      case 'miss': {
        const att = sh.sides[e.s].units[e.a], def = sh.sides[e.d].units[e.ti];
        const before = enOf(e.s, att.o);
        const paid = e.via === 'attack' && !e.free;
        if (paid) { att.acted = !att.starhour; pay(e.s, att.o, 1); }
        delete att.blind;
        S.caption = `${$t('{0} → {1} · мимо', att.name, def.name)}`;
        effect = () => {
          const t = paid ? bfx.orbs(1, unitEl(e.s, e.a), { fromEls: pipsOf(before - 1, before, e.s, att.o), side: e.s }) : 0;
          setTimeout(() => abx.abMiss(unitEl(e.s, e.a), unitEl(e.d, e.ti)), t); // выпад уходит в сторону, у цели — «мимо»
          return t + 440;
        };
        delay = 460;
        break;
      }
      case 'sleep': {
        const t = sh.sides[e.d].units[e.ti];
        const own = follow('sleep', () => ({ to: unitEl(e.d, e.ti) })); // «Колыбельная»: по карте съезжает ночная вуаль — след без проявления
        pending = () => { if (own) trKnown(e.d, t, 'sleep'); if (t.queen) t.emb = true; else t.sleep = abOf('lullaby')?.turns || 2; };
        S.caption = t.queen ? `${$t('{0} в Смущении', t.name)}` : `${$t('{0} засыпает', t.name)}`;
        effect = (onImpact) => (own ? own(onImpact) : null) ?? bfx.stun(unitEl(e.d, e.ti), { onImpact });
        if (own) delay = 0;
        break;
      }
      case 'wake': {
        const u = sh.sides[e.s].units[e.u];
        delete u.sleep;
        S.caption = `${$t('{0} проснулась', u.name)}`;
        effect = () => abx.abWake(unitEl(e.s, e.u)); // вуаль рывком уходит вверх
        delay = 200;
        break;
      }
      case 'away': {
        const t = sh.sides[e.d].units[e.ti];
        const drawn = !!(abCtx && abx.has(abCtx.id)); // силуэт открывает занавес — без проявления
        pending = () => { if (drawn) trKnown(e.d, t, 'away'); t.away = abOf('kidnap')?.turns || 2; t.taunt = false; };
        S.caption = `${$t('{0} похищена', t.name)}`;
        // занавес уже упал на карту (анимация «Похищения»): под ним её больше нет — дальше он улетает за край
        if (abCtx && abx.has(abCtx.id)) delay = 520;
        else effect = (onImpact) => bfx.stun(unitEl(e.d, e.ti), { onImpact });
        break;
      }
      case 'lifeswap': {
        const a = sh.sides[e.s].units[e.u], t = sh.sides[e.d].units[e.ti];
        const up = e.hp - a.hp, down = t.hp - e.thp;
        pending = () => { a.hp = e.hp; t.hp = e.thp; delete a.poison; delete a.sleep; };
        S.caption = `${$t('{0} и {1} меняются Харизмой', a.name, t.name)}`;
        const own = follow('lifeswap', () => ({ to: unitEl(e.d, e.ti), a: unitEl(e.s, e.u), up: `+${up}`, down: `−${down}` }));
        effect = (onImpact) => (own ? own(onImpact) : null) ?? (onImpact(), bfx.number(unitEl(e.s, e.u), `+${up}`, 'heal'), bfx.number(unitEl(e.d, e.ti), `−${down}`, 'dmg'), 520);
        delay = own ? 0 : 560;
        break;
      }
      case 'revive': {
        const S2 = sh.sides[e.s], u = S2.units[e.u];
        clearSt(u);
        Object.assign(u, { alive: true, hp: e.hp, shield: 0, emb: false, taunt: false, acted: true });
        S2.reserve = S2.reserve.filter((i) => i !== e.u);
        if (e.slot >= 0) S2.field[e.slot] = e.u; else S2.reserve.push(e.u);
        S.caption = e.slot >= 0 ? `${$t('{0} возвращается на подиум', u.name)}` : `${$t('{0} возвращается в запас', u.name)}`;
        const own = follow('revive', () => ({ to: unitEl(e.s, e.u), amt: `+${e.hp}` }));
        effect = () => { const d = own ? own(null) : null; if (d !== null) return d; const el = unitEl(e.s, e.u); if (el) return bfx.enter(el); bfx.number(miniEl(e.s, e.u), `+${e.hp}`, 'heal'); return 420; };
        delay = own ? 0 : 520;
        break;
      }
      case 'shield': {
        const u = sh.sides[e.s].units[e.u], add = e.shield - (u.shield || 0);
        pending = () => { u.shield = e.shield; };
        const text = `${$t('Щит +{0}', add > 0 ? add : e.shield)}`;
        const own = follow('shield', () => ({ to: unitEl(e.s, e.u), text, amt: `+${add > 0 ? add : e.shield}` }));
        effect = (onImpact) => (own ? own(onImpact) : null) ?? (onImpact(), bfx.number(unitEl(e.s, e.u), text, 'shield'), 240);
        delay = own ? 0 : 260;
        break;
      }
      case 'guardbreak': {
        const t = sh.sides[e.d].units[e.ti];
        pending = () => { t.shield = 0; t.taunt = false; for (const k of ['regen', 'thorns', 'ovation', 'ovationLeft', 'reflect', 'guard', 'starhour', 'shieldHold', 'dome']) delete t[k]; };
        S.caption = `${$t('{0}: щит и усиления сорваны', t.name)}`;
        const own = follow('guardbreak', () => ({ to: unitEl(e.d, e.ti) }));
        effect = (onImpact) => (own ? own(onImpact) : null) ?? (onImpact(), bfx.number(unitEl(e.d, e.ti), $t('щит сорван'), 'info'), 300);
        delay = own ? 0 : 320;
        break;
      }
      case 'drain': {
        sh.energy[e.d] = e.energy;
        if (sh.duo && e.en) sh.duo.en[e.d] = e.en.slice();
        S.caption = e.d === 'A' ? `${$t('Соперник крадёт {0} Вдохновение', e.n)}` : `${$t('−{0} Вдохновение у соперника', e.n)}`;
        delay = abCtx && abx.has(abCtx.id) ? 400 : 380; // «Кража»: кристалл как раз долетит до шкалы — там его встретит событие inspire
        break;
      }
      case 'meteor': {
        // круг на подиуме стоит, пока метеор не упал
        pending = () => { if (sh.meteors) { const k = sh.meteors.findIndex((m) => m.s === e.s && m.slot === e.slot); if (k >= 0) sh.meteors.splice(k, 1); } };
        const t = e.ti !== null && e.ti !== undefined ? sh.sides[e.d].units[e.ti] : null;
        S.caption = t ? `${$t('Метеор падает на {0}', t.name)}` : $t('Метеор упал в пустоту');
        abCtx = { id: 'meteor', s: e.s, a: null, n: 0, ev: {}, next: [], last: null }; // следом — удар метеора (abhit)
        effect = (onImpact) => abx.abMeteor(t ? unitEl(e.d, t.i) : slotEl(e.d, e.slot), { empty: !t, onImpact });
        delay = t ? 200 : 700;
        break;
      }
      // бой 2 на 2: игрок стороны нажал «Готово» (ход кончится, когда готовы оба) или вышел из боя — дальше за него ходит ИИ
      case 'ready': {
        if (sh.duo) sh.duo.ready[e.s][e.o] = true;
        const own = e.s === 'A' && e.o === seat;
        if (!own && sh.duo && !sh.duo.ready[e.s].every(Boolean)) S.caption = `${$t('{0}: готово', nickOf(e.s, e.o))}`;
        delay = own ? 0 : 260;
        break;
      }
      case 'left': {
        if (sh.duo) sh.duo.out[e.s][e.o] = true;
        S.caption = e.s === 'A' && e.o === seat ? $t('Ты вышел из боя — за тебя ходит ИИ') : `${$t('{0} выходит из боя — дальше ходит ИИ', nickOf(e.s, e.o))}`;
        delay = 900;
        break;
      }
      case 'jury': S.caption = `${$t('Решение жюри: {0}% против {1}%', e.a, e.b)}`; effect = () => { fx.juryBars(e.a, e.b); return 0; }; delay = 2300; break;
      case 'end': delay = 300; break;
    }
    if (delay || effect || pending) {
      renderBattle();
      let landed = false;
      const onImpact = () => { if (landed) return; landed = true; if (pending) { pending(); renderBattle(); } };
      let dur = 0;
      if (effect && !S.fast && !fx.reduced) { try { dur = effect(onImpact) || 0; } catch (err) { console.error(err); onImpact(); } }
      else onImpact();
      const wait = S.fast || fx.reduced ? Math.min(Math.max(delay, 120), 160) : Math.max(delay, dur);
      await sleep(S.autoBattle ? wait * 0.84 : wait);
      onImpact(); // эффект не дошёл до попадания (пропустили нажатием) — показать итог
    }
  }
  if (S.battle !== battle) return false;
  S.caption = '';
  S.battle = finalData;
  turnFromNow(finalData); // ход соперника показан — твоё время пошло только сейчас
  if (finalData.result) botTaunt(finalData.result.win ? 'botLose' : 'botWin');
  S.shadow = structuredClone(finalData.state);
  S.animating = false;
  if (finalData.result) S.autoBattle = false;
  renderBattle();
  // сдача, нажатая посреди показа (H.surrender), — сразу после него
  if (S.giveUp) { S.giveUp = false; if (!finalData.result) { act({ type: 'surrender' }); return true; } }
  const fst = finalData.state;
  if (fst.status === 'active' && fst.active === 'A' && fst.turn > 1) tut.emit('myTurn');
  maybeAutoEnd();
  return true;
}

// Бой для просмотров (?scene=skills | bosses | emotes): прежний бой, брошенный давно, сервер при входе доигрывает сам
// и отдаёт итог (окно «Победа» поверх просмотра) — тогда начинается новый
async function demoBattle() {
  const b = await api('battle/start');
  return b?.result ? api('battle/start') : b;
}

// Просмотр анимаций способностей (?scene=abilities, одна — &only=poison; со стороны соперника — &foe=1). Бой открывается,
// и способности по очереди проигрываются теми же событиями, что и в настоящем бою (playEvents): видно и анимацию, и
// след на карте, и как он срабатывает. Ход не идёт, на сервер ничего не уходит (S.demo), состояние боя после каждой
// возвращается к настоящему. Пока в списке те, у кого своя анимация (battle-abilities.js).
// window.__abDemo(id) — проиграть одну (для стенда покадровой съёмки, &manual=1 — без показа по кругу).
// &card=<id карты> (или третий параметр __abDemo) — применяет эта карта: так смотрят каноничные приёмы Mythic
// (battle-abilities.js, OWN). Нет её в команде — в просмотре ею становится тянка, которая применяет.
function abDemoSteps(id, b, foe, card = '') {
  const base = structuredClone(b.state);
  base.active = 'A'; base.status = 'active';
  base.energy = { A: 5, B: 5 };
  delete base.meteors;
  // просмотр — с чистого листа: соперник мог уже походить, а здесь все живы, с полной Харизмой и на начальных местах
  for (const s of ['A', 'B']) {
    const side = base.sides[s];
    for (const u of side.units) { clearSt(u); Object.assign(u, { alive: true, hp: u.maxHp, acted: false, emb: false, taunt: false, shield: 0 }); }
    if (!base.duo && !base.trial && side.units.length === 5) { side.field = [0, 1, 2]; side.reserve = [3, 4]; }
  }
  const me = foe ? 'B' : 'A', it = foe ? 'A' : 'B';
  const M = base.sides[me], T = base.sides[it];
  const fm = M.field.filter((i) => i !== null && M.units[i].alive), ft = T.field.filter((i) => i !== null && T.units[i].alive);
  if (!fm.length || !ft.length) return null;
  const A = abOf(id);
  // применяет та, чья это способность (роль и редкость), потом — любая этой роли; стоит в запасе — в просмотре выходит
  // на середину подиума; нет таких — средняя на подиуме
  const role = Object.keys(AB().of).find((r) => Object.values(AB().of[r]).some((pair) => pair.includes(id)));
  const own = (i) => M.units[i].role === role && (AB().of[role]?.[S.CARDS[M.units[i].id]?.rarity] || []).includes(id);
  const byRole = (i) => M.units[i].role === role;
  const C = card ? S.CARDS[card] : null, byCard = (i) => !!C && C.role === role && M.units[i].id === card;
  const bench = M.reserve.filter((i) => M.units[i].alive);
  let a;
  for (const [list, fit] of [[fm, byCard], [bench, byCard], [fm, own], [bench, own], [fm, byRole], [bench, byRole]]) {
    const r = list.find(fit);
    if (r === undefined) continue;
    if (list === bench) {
      const slot = Math.min(1, M.field.length - 1), out = M.field[slot];
      if (out === null) continue;
      M.field[slot] = r; M.reserve = M.reserve.map((i) => (i === r ? out : i));
    }
    a = r;
    break;
  }
  a ??= fm[Math.min(1, fm.length - 1)];
  // названной карты в команде нет — в просмотре ею становится та, что применяет (имя, роль и стиль — её)
  if (C && C.role === role && M.units[a].id !== card) Object.assign(M.units[a], { id: card, name: C.name, role: C.role, style: C.style });
  // остальные участницы сцен: соперница посередине, вторая соперница, запасная соперника, две свои на подиуме
  const t = ft[Math.min(1, ft.length - 1)], t2 = ft.find((i) => i !== t) ?? t, tr = T.reserve.find((i) => T.units[i].alive);
  const field = M.field.filter((i) => i !== null), al = field.find((i) => i !== a) ?? a, al2 = field.find((i) => i !== a && i !== al) ?? a;
  const D = { ...b, state: base, events: [], result: null };
  const out = (steps) => Object.assign(steps, { start: D });
  const withState = (fn, from = D) => { const d = structuredClone(from); fn(d.state); return d; };
  const U = (d, s, i) => d.sides[s].units[i], tu = (d) => d.sides[it].units[t], mu = (d) => d.sides[me].units[a];
  // состояние после применения: способность оплачена, тянка сходила («Звёздный час» хода не тратит)
  const done = (fn, from = D) => withState((d) => { d.energy[me] = Math.max(0, d.energy[me] - (A.cost || 0)); mu(d).acted = id !== 'starhour'; fn?.(d); }, from);
  const pct = (s, i, k) => Math.max(1, Math.round(base.sides[s].units[i].maxHp * k)), dmgOf = (i, k) => pct(it, i, k);
  const left = (s, i, dmg) => Math.max(1, base.sides[s].units[i].hp - dmg);
  const head = (x = {}) => ({ t: 'ability', s: me, a, id, k: 0, name: A.name, ...x });
  const hit = (ti, dmg, x = {}) => ({ t: 'abhit', s: me, a, d: it, ti, dmg, abs: 0, crit: false, adv: 0, hp: left(it, ti, dmg), ...x });
  const pose = (s, i, d, ti, dmg, x = {}) => ({ t: 'attack', s, a: i, d, ti, dmg, abs: 0, crit: false, adv: 0, hp: left(d, ti, dmg), ...x }); // обычный удар
  const heal = (ti, amt, hp, x = {}) => ({ t: 'heal', s: me, a, ti, amt, hp, ...x });
  const shield = (u, v) => ({ t: 'shield', s: me, u, shield: v });
  const stun = (ti) => ({ t: 'stun', s: me, a, d: it, ti });
  const tick = (ti, dmg) => ({ t: 'poison', s: me, a: null, d: it, ti, dmg, abs: 0, crit: false, adv: 0, hp: left(it, ti, dmg) });
  switch (id) {
    // ---- Муза
    case 'regen': {
      const max = M.units[al].maxHp, hp0 = pct(me, al, 0.35), hp1 = Math.min(max, hp0 + pct(me, al, A.now || 0.4)), hp2 = Math.min(max, hp1 + pct(me, al, A.pct || 0.25));
      const s0 = withState((d) => { U(d, me, al).hp = hp0; }), s1 = done((d) => { Object.assign(U(d, me, al), { hp: hp1, regen: A.turns }); });
      return out([
        { from: s0, events: [head({ d: me, ti: al }), heal(al, hp1 - hp0, hp1)], after: s1, hold: 700 },
        { events: [heal(al, hp2 - hp1, hp2, { a: null, regen: true })], after: withState((d) => { Object.assign(U(d, me, al), { hp: hp2, regen: A.turns - 1 }); }, s1), hold: 600 }, // начало хода: росток качается
      ]);
    }
    case 'cleanse': {
      const hp = (i) => pct(me, i, 0.6), amt = (i) => pct(me, i, A.heal || 0.25);
      const s0 = withState((d) => { for (const i of field) U(d, me, i).hp = hp(i); U(d, me, al).poison = 2; Object.assign(U(d, me, al2), { emb: true, mark: 2 }); });
      return out([{ from: s0, events: [head(), ...field.map((i) => heal(i, amt(i), hp(i) + amt(i)))], after: done((d) => { for (const i of field) U(d, me, i).hp = hp(i) + amt(i); }), hold: 700 }]);
    }
    case 'lullaby': {
      const dmg = dmgOf(t, 0.08), s1 = done((d) => { tu(d).sleep = A.turns; });
      return out([
        { events: [head({ d: it, ti: t }), { t: 'sleep', s: me, d: it, ti: t }], after: s1, hold: 900 },
        { events: [pose(me, al, it, t, dmg), { t: 'wake', s: it, u: t }], after: withState((d) => { delete tu(d).sleep; tu(d).hp = left(it, t, dmg); U(d, me, al).acted = true; d.energy[me] -= 1; }, s1), hold: 600 }, // урон будит
      ]);
    }
    case 'encore': {
      const dmg = dmgOf(t, 0.12), s0 = withState((d) => { U(d, me, al).acted = true; d.energy[me] -= 1; });
      return out([{ from: s0, events: [head({ d: me, ti: al }), pose(me, al, it, t, dmg, { free: true })], after: done((d) => { tu(d).hp = left(it, t, dmg); }, s0), hold: 600 }]);
    }
    case 'poison': {
      const dmg = dmgOf(t, 0.07), s1 = done((d) => { tu(d).poison = A.turns; });
      return out([
        { events: [head({ d: it, ti: t })], after: s1, hold: 700 },
        { events: [tick(t, dmg)], after: withState((d) => { tu(d).poison = A.turns - 1; tu(d).hp = left(it, t, dmg); }, s1), hold: 700 }, // начало её хода: капли срываются
      ]);
    }
    case 'plague': {
      const dm = (i) => dmgOf(i, 0.04), s1 = done((d) => { for (const i of ft) U(d, it, i).poison = A.turns; });
      return out([
        { events: [head()], after: s1, hold: 700 },
        { events: ft.map((i) => tick(i, dm(i))), after: withState((d) => { for (const i of ft) Object.assign(U(d, it, i), { poison: A.turns - 1, hp: left(it, i, dm(i)) }); }, s1), hold: 600 },
      ]);
    }
    case 'heal2': {
      const who = [...new Set([al, al2 === al ? a : al2])], hp0 = (i) => pct(me, i, 0.3), amt = (i) => pct(me, i, A.heal || 0.6);
      const s0 = withState((d) => { for (const i of who) U(d, me, i).hp = hp0(i); });
      return out([{ from: s0, events: [head(), ...who.map((i) => heal(i, amt(i), hp0(i) + amt(i)))], after: done((d) => { for (const i of who) U(d, me, i).hp = hp0(i) + amt(i); }, s0), hold: 700 }]);
    }
    case 'vampire': {
      const dmg = dmgOf(t, 0.18), hp0 = pct(me, al, 0.3), hp1 = Math.min(M.units[al].maxHp, hp0 + dmg), s0 = withState((d) => { U(d, me, al).hp = hp0; });
      return out([{ from: s0, events: [head({ d: it, ti: t }), hit(t, dmg), heal(al, hp1 - hp0, hp1)], after: done((d) => { tu(d).hp = left(it, t, dmg); U(d, me, al).hp = hp1; }, s0), hold: 700 }]);
    }
    case 'lifeswap': {
      const hp0 = pct(me, al, 0.2), hp1 = M.units[al].maxHp, thp = pct(it, t, 0.2), s0 = withState((d) => { U(d, me, al).hp = hp0; });
      return out([{ from: s0, events: [head({ d: it, ti: t }), { t: 'lifeswap', s: me, u: al, hp: hp1, d: it, ti: t, thp }], after: done((d) => { U(d, me, al).hp = hp1; tu(d).hp = thp; }, s0), hold: 800 }]);
    }
    case 'revive': {
      const slot = M.field.indexOf(al), hp = pct(me, al, A.hp || 0.5);
      if (al === a || slot < 0) return null;
      const s0 = withState((d) => { Object.assign(U(d, me, al), { alive: false, hp: 0 }); d.sides[me].field[slot] = null; });
      return out([{ from: s0, events: [head({ d: me, ti: al }), { t: 'revive', s: me, u: al, hp, slot }], after: done((d) => { Object.assign(U(d, me, al), { hp, acted: true }); }), hold: 800 }]);
    }
    // ---- Звезда
    case 'double': {
      const d1 = dmgOf(t, 0.14), d2 = dmgOf(t, 0.15);
      return out([{ events: [head({ d: it, ti: t }), hit(t, d1), hit(t, d2, { hp: left(it, t, d1 + d2) })], after: done((d) => { tu(d).hp = left(it, t, d1 + d2); }), hold: 600 }]);
    }
    case 'allin': {
      const dmg = dmgOf(t, 0.26), pay = pct(me, a, A.self || 0.25);
      return out([{ events: [head({ d: it, ti: t }), hit(t, dmg), { t: 'selfhit', s: me, u: a, dmg: pay, hp: left(me, a, pay) }], after: done((d) => { tu(d).hp = left(it, t, dmg); mu(d).hp = left(me, a, pay); }), hold: 700 }]);
    }
    case 'pierce': {
      const dmg = dmgOf(t, 0.24), s0 = withState((d) => { Object.assign(tu(d), { shield: pct(it, t, 0.25), taunt: true }); });
      return out([{ from: s0, events: [head({ d: it, ti: t }), hit(t, dmg)], after: done((d) => { tu(d).hp = left(it, t, dmg); }, s0), hold: 600 }]);
    }
    case 'blind': {
      const dmg = dmgOf(t, 0.14), s1 = done((d) => { tu(d).hp = left(it, t, dmg); tu(d).blind = true; });
      return out([
        { events: [head({ d: it, ti: t }), hit(t, dmg)], after: s1, hold: 700 },
        { events: [{ t: 'miss', s: it, a: t, d: me, ti: a, via: 'attack' }], after: withState((d) => { delete tu(d).blind; tu(d).acted = true; d.energy[it] -= 1; }, s1), hold: 600 }, // ослеплённая бьёт мимо
      ]);
    }
    case 'fan': {
      const d1 = dmgOf(t, 0.16), d2 = dmgOf(t2, 0.16), two = t2 !== t;
      return out([{ events: [head({ d: it, ti: t }), hit(t, d1), ...(two ? [hit(t2, d2)] : [])], after: done((d) => { tu(d).hp = left(it, t, d1); if (two) U(d, it, t2).hp = left(it, t2, d2); }), hold: 600 }]);
    }
    case 'execute': {
      const dmg = dmgOf(t, 0.16), low = pct(it, t, 0.35), slot = T.field.indexOf(t);
      const s2 = withState((d) => { tu(d).hp = low; });
      return out([
        { events: [head({ d: it, ti: t }), hit(t, dmg)], after: done((d) => { tu(d).hp = left(it, t, dmg); }), hold: 600 }, // Харизмы больше половины — обычный удар
        { from: s2, events: [head({ d: it, ti: t }), hit(t, low, { hp: 0, exec: true }), { t: 'ko', s: it, u: t }],
          after: withState((d) => { Object.assign(tu(d), { alive: false, hp: 0 }); d.sides[it].field[slot] = null; d.energy[me] -= A.cost || 0; }, s2), hold: 800 }, // добила — ходит ещё
      ]);
    }
    case 'sniper': {
      const x = tr ?? t, dmg = dmgOf(x, 0.3);
      return out([{ events: [head({ d: it, ti: x }), hit(x, dmg)], after: done((d) => { U(d, it, x).hp = left(it, x, dmg); }), hold: 600 }]);
    }
    case 'meteor': {
      const slot = T.field.indexOf(t), dmg = dmgOf(t, 0.45), s1 = done((d) => { d.meteors = [{ s: me, slot }]; });
      return out([
        { events: [head({ d: it, ti: t })], after: s1, hold: 900 },
        { events: [{ t: 'meteor', s: me, d: it, slot, ti: t }, hit(t, dmg)], after: withState((d) => { delete d.meteors; tu(d).hp = left(it, t, dmg); }, s1), hold: 700 }, // начало её следующего хода: падает
      ]);
    }
    case 'starhour': {
      const dmg = dmgOf(t, 0.14), s1 = done((d) => { mu(d).starhour = true; });
      return out([
        { events: [head()], after: s1, hold: 700 },
        { events: [pose(me, a, it, t, dmg)], after: withState((d) => { tu(d).hp = left(it, t, dmg); d.energy[me] -= 1; }, s1), hold: 600 }, // ходит снова: кайма вспыхивает
      ]);
    }
    case 'starfall': {
      const dm = (i, k) => dmgOf(i, 0.16 + k * 0.02);
      return out([{ events: [head(), ...ft.map((i, k) => hit(i, dm(i, k)))], after: done((d) => { ft.forEach((i, k) => { U(d, it, i).hp = left(it, i, dm(i, k)); }); }), hold: 800 }]);
    }
    // ---- Икона
    case 'bash': {
      const dmg = dmgOf(t, 0.16), sh = Math.max(1, Math.round(dmg * (A.shield || 0.25)));
      return out([{ events: [head({ d: it, ti: t }), hit(t, dmg), shield(a, sh)], after: done((d) => { tu(d).hp = left(it, t, dmg); mu(d).shield = sh; }), hold: 700 }]);
    }
    case 'thorns': {
      const sh = Math.round(M.units[a].maxHp * (A.shield || 0.25)), dmg = Math.max(2, Math.min(sh, pct(me, a, 0.12))), back = Math.max(1, Math.round(dmg / 2));
      const s1 = done((d) => { Object.assign(mu(d), { thorns: 1, taunt: true, shield: sh }); });
      return out([
        { events: [head(), { t: 'taunt', s: me, a, shield: sh }], after: s1, hold: 600 },
        // соперница бьёт по шипам — и получает половину обратно
        { events: [pose(it, t, me, a, dmg, { abs: dmg, hp: M.units[a].hp }), { t: 'thorns', s: me, a, d: it, ti: t, dmg: back, abs: 0, crit: false, adv: 0, hp: left(it, t, back) }],
          after: withState((d) => { mu(d).shield = sh - dmg; Object.assign(tu(d), { hp: left(it, t, back), acted: true }); d.energy[it] -= 1; }, s1), hold: 700 },
      ]);
    }
    case 'cover': {
      const dmg = dmgOf(t, 0.13), sh = Math.max(1, Math.round(dmg * (A.shield || 0.8))), s0 = withState((d) => { U(d, me, al).hp = pct(me, al, 0.4); });
      return out([{ from: s0, events: [head({ d: it, ti: t }), hit(t, dmg), shield(al, sh)], after: done((d) => { tu(d).hp = left(it, t, dmg); U(d, me, al).shield = sh; }, s0), hold: 700 }]);
    }
    case 'ovation': {
      const sh = pct(me, a, A.shield || 0.15), dmg = Math.max(1, Math.min(sh, pct(me, a, 0.1)));
      const s1 = done((d) => { Object.assign(mu(d), { ovation: 1, ovationLeft: A.max || 2, taunt: true, shield: sh }); });
      return out([
        { events: [head(), { t: 'taunt', s: me, a, shield: sh }], after: s1, hold: 600 },
        // по Иконе бьют — ей достаётся Вдохновение
        { events: [pose(it, t, me, a, dmg, { abs: dmg, hp: M.units[a].hp }), { t: 'inspire', s: me, a, n: 1, energy: s1.state.energy[me] + 1 }],
          after: withState((d) => { Object.assign(mu(d), { ovationLeft: (A.max || 2) - 1, shield: sh - dmg }); tu(d).acted = true; d.energy[it] -= 1; d.energy[me] += 1; }, s1), hold: 700 },
      ]);
    }
    case 'wall': {
      const sh = (i) => pct(me, i, A.shield || 0.5);
      return out([{ events: [head(), ...field.map((i) => shield(i, sh(i)))], after: done((d) => { for (const i of field) U(d, me, i).shield = sh(i); }), hold: 700 }]);
    }
    case 'revenge': {
      const dmg = dmgOf(t, 0.34);
      return out([{ events: [head({ d: it, ti: t }), hit(t, dmg)], after: done((d) => { tu(d).hp = left(it, t, dmg); }), hold: 700 }]);
    }
    case 'reflect': {
      const d1 = dmgOf(t, 0.12), d2 = dmgOf(t2, 0.12), s1 = done((d) => { Object.assign(mu(d), { reflect: A.n || 2, taunt: true }); });
      const s2 = withState((d) => { mu(d).reflect = 1; Object.assign(tu(d), { hp: left(it, t, d1), acted: true }); d.energy[it] -= 1; }, s1);
      const back = (i, dmg, hp) => [{ t: 'reflect', s: me, u: a, d: it, ti: i, dmg, via: 'attack' }, { t: 'abhit', s: me, a, d: it, ti: i, dmg, abs: 0, crit: false, adv: 0, hp }];
      return out([
        { events: [head(), { t: 'taunt', s: me, a, shield: 0 }], after: s1, hold: 600 },
        { events: back(t, d1, left(it, t, d1)), after: s2, hold: 500 }, // удар возвращается той, кто ударил
        { events: back(t2, d2, left(it, t2, t2 === t ? d1 + d2 : d2)), after: withState((d) => { delete mu(d).reflect; Object.assign(U(d, it, t2), { hp: left(it, t2, t2 === t ? d1 + d2 : d2), acted: true }); d.energy[it] -= 1; }, s2), hold: 700 }, // второй — и панель рассыпается
      ]);
    }
    case 'guard': {
      const dmg = pct(me, al, 0.12), back = dmgOf(t, 0.1), s1 = done((d) => { mu(d).guard = true; });
      return out([
        { events: [head()], after: s1, hold: 700 },
        // соперница бьёт её союзницу — «Страж» отвечает
        { events: [pose(it, t, me, al, dmg), { t: 'abhit', s: me, a, d: it, ti: t, dmg: back, abs: 0, crit: false, adv: 0, hp: left(it, t, back) }],
          after: withState((d) => { U(d, me, al).hp = left(me, al, dmg); Object.assign(tu(d), { hp: left(it, t, back), acted: true }); d.energy[it] -= 1; }, s1), hold: 700 },
      ]);
    }
    case 'judgment': {
      const list = ft.length > 2 ? ft.slice(0, -1) : ft, dm = (i, k) => dmgOf(i, 0.14 + k * 0.16); // последняя за прошлый ход не била — пустая бирка
      return out([{ events: [head(), ...list.map((i, k) => hit(i, dm(i, k)))], after: done((d) => { list.forEach((i, k) => { U(d, it, i).hp = left(it, i, dm(i, k)); }); }), hold: 800 }]);
    }
    case 'dome': {
      const s1 = done((d) => { for (const i of field) Object.assign(U(d, me, i), { shield: M.units[i].maxHp, dome: M.units[a].id, shieldHold: (A.turns || 2) - 1 }); });
      return out([
        { events: [head(), ...field.map((i) => shield(i, M.units[i].maxHp))], after: s1, hold: 900 },
        // срок вышел — грани осыпаются
        { from: withState((d) => { for (const i of field) U(d, me, i).shieldHold = 0; }, s1), events: [{ t: 'turn', s: me, n: (base.turn || 1) + 2, energy: 5 }], after: withState((d) => { d.active = me; }), hold: 700 },
      ]);
    }
    // ---- Бунтарка
    case 'steal': {
      const s0 = withState((d) => { d.energy.A = 3; d.energy.B = 3; });
      return out([{ from: s0, events: [head(), { t: 'drain', s: me, d: it, n: 1, energy: 2 }, { t: 'inspire', s: me, a, n: 1, energy: 3 }], after: withState((d) => { d.energy[me] = 3; d.energy[it] = 2; mu(d).acted = true; }), hold: 700 }]);
    }
    case 'frame': {
      const dmg = dmgOf(t, 0.2);
      if (t2 === t) return null;
      return out([{ events: [head({ d: it, ti: t }), { t: 'abhit', s: me, a: t2, d: it, ti: t, dmg, abs: 0, crit: false, adv: 0, hp: left(it, t, dmg), ff: true }], after: done((d) => { tu(d).hp = left(it, t, dmg); }), hold: 700 }]);
    }
    case 'mark': {
      const dmg = dmgOf(t, 0.22), s1 = done((d) => { tu(d).mark = A.turns; });
      return out([
        { events: [head({ d: it, ti: t })], after: s1, hold: 700 },
        { events: [pose(me, al, it, t, dmg)], after: withState((d) => { tu(d).hp = left(it, t, dmg); U(d, me, al).acted = true; d.energy[me] -= 1; }, s1), hold: 600 }, // по отмеченной бьют сильнее
      ]);
    }
    case 'stash': {
      const s0 = withState((d) => { d.energy[me] = 3; });
      return out([{ from: s0, events: [head(), { t: 'inspire', s: me, a, n: 1, energy: 4 }], after: withState((d) => { d.energy[me] = 4; mu(d).acted = true; }), hold: 600 }]);
    }
    case 'kick': {
      const slot = T.field.indexOf(t);
      if (tr === undefined) return null;
      return out([{ events: [head({ d: it, ti: t }), { t: 'swap', s: it, out: t, in: tr, slot, kick: true }], after: done((d) => { const S2 = d.sides[it]; S2.field[slot] = tr; S2.reserve = S2.reserve.map((i) => (i === tr ? t : i)); }), hold: 800 }]);
    }
    case 'disarm': {
      const dmg = dmgOf(t, 0.18), s0 = withState((d) => { Object.assign(tu(d), { shield: pct(it, t, 0.3), taunt: true, thorns: 1 }); });
      return out([{ from: s0, events: [head({ d: it, ti: t }), { t: 'guardbreak', s: me, a, d: it, ti: t }, hit(t, dmg)], after: done((d) => { tu(d).hp = left(it, t, dmg); }), hold: 700 }]);
    }
    case 'scandal': {
      const who = [...new Set([t, t2])];
      return out([{ events: [head({ d: it, ti: t }), ...who.map(stun)], after: done((d) => { for (const i of who) U(d, it, i).emb = true; }), hold: 900 }]);
    }
    case 'kidnap': {
      const s1 = done((d) => { tu(d).away = A.turns; });
      return out([
        { events: [head({ d: it, ti: t }), { t: 'away', s: me, d: it, ti: t }], after: s1, hold: 900 },
        // её ход прошёл дважды — возвращается
        { events: [{ t: 'endturn', s: it }], after: withState((d) => { tu(d).away = 1; }, s1), hold: 300 },
        { events: [{ t: 'endturn', s: it }], after: done(), hold: 700 },
      ]);
    }
    case 'discord': {
      if (t2 === t) return null;
      const d1 = dmgOf(t2, 0.16), d2 = dmgOf(t, 0.16), ff = (by, ti, dmg) => ({ t: 'abhit', s: me, a: by, d: it, ti, dmg, abs: 0, crit: false, adv: 0, hp: left(it, ti, dmg), ff: true });
      return out([{ events: [head({ d: it, ti: t }), ff(t, t2, d1), ff(t2, t, d2)], after: done((d) => { U(d, it, t2).hp = left(it, t2, d1); tu(d).hp = left(it, t, d2); }), hold: 800 }]);
    }
    case 'riot': return out([{ events: [head(), ...ft.map(stun)], after: done((d) => { for (const i of ft) U(d, it, i).emb = true; }), hold: 900 }]);
    default: return null;
  }
}
async function abDemoPlay(id, b, foe = false, card = '') {
  const steps = abDemoSteps(id, b, foe, card);
  if (!steps) return false;
  // с чего начинается просмотр: настоящий бой, мой ход, полное Вдохновение, никто не ходил (abDemoSteps)
  const start = steps.start;
  let cur = start;
  for (const st of steps) {
    if (S.battle?.id !== b.id) return false;
    cur = st.from || cur;
    S.battle = cur; S.shadow = structuredClone(cur.state);
    renderBattle();
    S.fast = false;
    await playEvents(st.events, st.after);
    S.animating = true;
    cur = st.after;
    await sleep(st.hold || 500);
  }
  S.battle = start; S.shadow = structuredClone(start.state); // как было
  S.caption = '';
  renderBattle();
  return true;
}
async function demoAbilities(only, foe, manual, card = '') {
  const b = await api('battle/start');
  await openBattle(b, false);
  clearInterval(S.timer);
  clearInterval(S.pvpT);
  S.demo = true; // act() ничего не шлёт
  S.animating = true;
  // названа карта (&card=) и способности не перечислены — показываются только те, у которых у неё свой вид
  const ids = Object.keys(AB()?.list || {}).filter((id) => abx.has(id) && (only ? only.split(',').includes(id) : !card || abx.ownCards(id).includes(card)));
  window.__abDemo = (id, asFoe = foe, by = card) => abDemoPlay(id, b, asFoe, by);
  window.__abOwn = abx.ownSwitch; // стенд: __abOwn(false) — та же карта показывает общую анимацию (сравнение нагрузки)
  if (manual) return;
  for (let round = 0; round < 40 && S.battle?.id === b.id; round++) {
    for (const id of ids) {
      if (S.battle?.id !== b.id) return;
      S.caption = abOf(id).name;
      await abDemoPlay(id, b, foe, card);
      await sleep(500);
    }
  }
}

// Просмотр навыков (?scene=skills): твой бой открывается, и бойцы на подиуме — сначала твои, потом соперницы —
// по очереди применяют навык, а потом обычную атаку по своему стилю, с теми же анимациями и звуками, что в настоящем
// бою (у Mythic и Legendary перед навыком — вставка во весь экран, у каждой второй атаки — «Ослепительно»).
// Ход не идёт: таймер стоит, на сервер ничего не уходит, здоровье и Вдохновение не меняются. Круг повторяется.
async function demoSkills() {
  const b = await demoBattle();
  await openBattle(b, false);
  clearInterval(S.timer); // таймер хода стоит — никто не ходит за игрока
  S.animating = true; // нажатия по картам не начинают действий
  const st = b.state, R = S.roster;
  const field = (side) => st.sides[side].field.filter((i) => i !== null);
  for (let round = 0; round < 30; round++) {
    for (const side of ['A', 'B']) {
      if (S.battle !== b) return;
      const mine = side === 'A';
      bfx.turn(mine ? $t('Твой ход') : $t('Ход соперника'), mine);
      if (mine) bfx.energyGain(pipEls(0, 3, 'A').reverse());
      await sleep(900);
      for (const [k, i] of field(side).entries()) {
        if (S.battle !== b) return; // вышли из боя
        S.fast = false; // нажатие по карте в бою ускоряет анимации — здесь смотрим в обычном темпе
        const u = st.sides[side].units[i], c = S.CARDS[u.id], sk = R.skills[u.role];
        const other = mine ? 'B' : 'A';
        const caster = () => unitEl(side, i);
        const foe = () => unitEl(other, field(other)[(k + round) % field(other).length]);
        // навык: сгустки Вдохновения, вставка (Mythic / Legendary) или подпись у карты, подготовка и результат
        renderBattle();
        const t = bfx.orbs(sk.cost, caster(), { side });
        const cut = c && (c.rarity === 'mythic' || c.rarity === 'legendary')
          ? bfx.cutIn({ rarity: c.rarity, art: artSrc(c, true), name: esc(u.name), skill: esc(sk.name), side }) : 0;
        if (!cut) bfx.skillTag(caster(), esc(u.name), esc(sk.name), mine);
        await sleep(Math.max(t, cut - 140));
        await sleep(bfx.cast(u.role, caster(), 0) || 300);
        if (u.role === 'star' || u.role === 'rebel') {
          await sleep(bfx.skillHit(u.role, caster(), foe(), { crit: u.role === 'star' }));
          if (u.role === 'rebel') await sleep(bfx.stun(foe()));
        } else if (u.role === 'muse') {
          const ally = field(side).find((j) => j !== i) ?? i;
          await sleep(bfx.heal(caster(), unitEl(side, ally)));
        } else {
          await sleep(bfx.taunt(caster(), fieldEls(other)));
        }
        await sleep(700);
        // обычная атака «Позировать» по её стилю: Элегантная — золотая бабочка, Дерзкая — поцелуй, Милая — сердечки.
        // Каждая вторая — «Ослепительно», стиль по кругу удачный / обычный / неудачный — с цифрой урона и наклейками,
        // как в настоящем бою (здоровье здесь не меняется)
        const crit = (k + round) % 2 === 1, adv = ((k + round) % 3) - 1;
        const t2 = bfx.orbs(1, caster(), { side });
        await sleep(bfx.attack(caster, foe, { style: u.style, crit, adv, dmg: `−${90 + 37 * ((k + round) % 3)}`, side, delay: t2 }));
        renderBattle();
        await sleep(1000);
      }
    }
  }
}

// Просмотр приёмов боссов (?scene=bosses, прежнее ?scene=queens): бой Испытания без хода — твой подиум против босса, и все боссы
// по очереди делают свой приём: вставка, анимация и звук — те же, что в настоящем бою (события проигрывает playEvents).
// С сервера берутся только неделя королев и твой подиум (начало обычного боя, как в ?scene=skills); здоровье
// и Вдохновение не меняются, круг повторяется.
async function demoQueens() {
  const tv = await api('trials');
  const only = new URLSearchParams(location.search).get('boss'); // &boss=<id> — только этот злодей
  // и рейд-боссы новогоднего ивента (15.12.2026; приёмы — в ростере ивента): &boss=douma | kuzan | kaeya | gray — на арене рейда
  const raid = S.roster?.ny?.raid?.bosses || [], raidIds = new Set(raid.map((x) => x.id));
  const week = [...(tv?.week || []), ...raid].filter((x) => x.move && (!only || x.id === only));
  if (!week.length) { toast($t('Нужен свежий сервер: в неделе королев нет приёмов')); return; }
  const b = await demoBattle();
  const st = b.state, B = st.sides.B;
  const base = B.units[B.field.find((i) => i !== null) ?? 0];
  const setQueen = (x) => { // королева — одна карта в центре подиума, Харизма втрое больше обычной
    const c = S.CARDS[x.id];
    B.units = [{ ...base, i: 0, id: x.id, name: x.name, style: c?.style || base.style, role: c?.role || base.role, alt: 0, captain: false,
      queen: true, alive: true, emb: false, acted: false, shield: 0, taunt: false, cd: 0, hp: base.maxHp * 3, maxHp: base.maxHp * 3 }];
    B.field = [null, 0, null]; B.reserve = [];
    st.trial = { queen: 0, move: { ...x.move, every: 1 }, rule: { kind: 'none', text: '' }, qTurns: 0, hpMult: 3 };
    st.energy.A = 3; st.active = 'B';
    b.trial = { step: 1, queen: x.id, move: x.move, rule: { text: $t('просмотр приёмов') }, ...(raidIds.has(x.id) ? { raid: true } : {}) };
    b.opp = { ...b.opp, kind: 'queen', name: x.name };
    b.id = `queens-${x.id}`; // другая королева — бой перерисовывается целиком (battleKey), а не точечно
  };
  setQueen(week[0]);
  week.forEach((x) => stageLoad(bossStageOf(x.id) || (raidIds.has(x.id) ? 'raid' : null))); // у каждого босса — своя арена
  await openBattle(b, false);
  clearInterval(S.timer); // таймер хода стоит
  for (let round = 0; round < 10; round++) {
    for (const x of week) {
      if (S.battle !== b) return; // вышли из боя
      setQueen(x);
      const root = $('#battle'), isl = fx.islandScene(S.me.island?.index ?? 0).id;
      const rd = raidIds.has(x.id);
      if (root) battleStage(root, bossStageOf(x.id) || (rd ? 'raid' : isl));
      snd.ambience(BOSS_AMB[x.id] || (rd ? 'ice' : isl));
      S.shadow = structuredClone(st);
      S.animating = true; // нажатия по картам не начинают действий
      S.fast = false;
      renderBattle();
      await sleep(900);
      const A = st.sides.A.field.filter((i) => i !== null);
      const ev = { t: 'queen', kind: x.move.kind, s: 'B', a: 0, name: x.move.name };
      const events = [];
      const qhit = (ti, extra = {}) => { const u = st.sides.A.units[ti]; return { t: 'qhit', s: 'B', a: 0, d: 'A', ti, dmg: Math.round(u.maxHp * 0.12), abs: 0, hp: u.hp, crit: false, ...extra }; };
      const kind = x.move.kind;
      const blow = (t, ti, extra = {}) => { const u = st.sides.A.units[ti]; return { t, s: 'B', a: 0, d: 'A', ti, dmg: Math.round(u.maxHp * 0.2), abs: 0, crit: false, adv: 0, hp: u.hp, ...extra }; };
      // злодей со своими ударами (battle-bosses.js): сначала удар, навык роли и что за ним — у Звезды удар, у Бунтарки
      // удар и Смущение, у Иконы щит с провокацией; потом приём (у Тартальи всё это — в его показе ниже)
      if (kind !== 'riptide' && abx.bossHas(x.id, 'attack')) {
        const role = B.units[0].role, t1 = A[1] ?? A[0], t2 = A[2] ?? A[0];
        events.push(blow('attack', t1), { t: 'skill', s: 'B', a: 0, role, name: S.roster.skills?.[role]?.name || '' });
        if (role === 'star') events.push(blow('hit', t2, { adv: 1 }));
        else if (role === 'rebel') events.push(blow('hit', t2), { t: 'stun', s: 'B', a: 0, d: 'A', ti: t2 });
        else if (role === 'icon') events.push({ t: 'taunt', s: 'B', a: 0, shield: Math.round(B.units[0].maxHp * 0.1) });
      }
      if (kind === 'heal') events.push({ ...ev, amt: Math.round(base.maxHp * 0.6), hp: B.units[0].hp });
      else if (kind === 'surge') events.push({ ...ev, add: 2, energy: st.energy.B });
      else if (kind === 'crows' || kind === 'tsukuyomi') events.push({ ...ev, d: 'A', ti: A[0] });
      else if (kind === 'drain') events.push({ ...ev, took: 1, energy: 2 });
      else if (kind === 'armor') events.push({ ...ev, style: { bold: 'elegant', elegant: 'cute', cute: 'bold' }[B.units[0].style] || 'bold' });
      // боссы-злодеи: морок — и удар в него; регенерация раненого; адаптация к стилю первой тянки; добивание; очередь
      else if (kind === 'mirage') events.push({ ...ev }, { t: 'mirage', s: 'A', a: A[0], d: 'B', ti: 0, via: 'attack' });
      else if (kind === 'regen') events.push({ ...ev, amt: Math.round(base.maxHp * 0.6), hp: B.units[0].hp, low: true });
      else if (kind === 'adapt') events.push({ ...ev, style: st.sides.A.units[A[0]].style });
      else if (kind === 'death') events.push({ ...ev, d: 'A', ti: A[0], exec: true }, qhit(A[0], { exec: true }));
      else if (kind === 'riptide') { // Тарталья: выстрел, навык (замах и удар), метка, удар по помеченной и волна по остальным
        const m = A[0], role = B.units[0].role;
        events.push(blow('attack', A[1] ?? m),
          { t: 'skill', s: 'B', a: 0, role, name: S.roster.skills?.[role]?.name || '' }, blow('hit', A[2] ?? m, { adv: 1 }),
          { ...ev, d: 'A', ti: m }, blow('attack', m, { crit: true }),
          ...A.slice(1).map((ti) => qhit(ti, { rip: m })));
      }
      else if (kind === 'gun') {
        const shots = [0, 1, 2, 1, 0].map((k) => A[k] ?? A[0]);
        events.push({ ...ev, d: 'A', shots }, ...shots.map((ti) => qhit(ti)));
      } else { // aoe, cleave, cage, shrine, rumbling (он — и по запасу)
        const targets = kind === 'cleave' ? A.slice(0, 2) : A;
        const bench = kind === 'rumbling' ? st.sides.A.reserve.filter((i) => st.sides.A.units[i].alive) : [];
        events.push({ ...ev, d: 'A', targets, bench, lvl: 2 });
        for (const ti of [...targets, ...bench]) events.push(qhit(ti, { crit: ti === targets[0] }));
      }
      if (!(await playEvents(events, b))) return; // в конце бой возвращается к исходному виду
      await sleep(1200);
    }
  }
}

// ---------- живой бой с другом (server/game/duel.js) ----------
// Вызов из карточки друга → окно ожидания (раз в 1,2 с duel/status) → бой. Входящий вызов — окно «Принять / Отказаться»
// (раз в 4 с duel/inbox, пока игра открыта и ничем не занята). В бою, пока ходит соперник, клиент раз в секунду
// спрашивает pvp/poll с номера последнего увиденного события (b.seq) и проигрывает его ходы теми же анимациями.
// Себя каждый видит внизу (стороной A) — сервер зеркалит бой для второго игрока, так что весь бой тот же.
const DUEL_POLL = 1000, DUEL_INBOX = 4000;
const duelLeft = (until) => Math.max(0, Math.ceil((until - now()) / 1000));

async function duelInvite(id) {
  const r = await api('duel/invite', { id: Number(id) });
  S.lastDuel = Number(id);
  S.duelWait = { nick: r.nick, until: r.expiresAt };
  openSheet(`<div class="duel-wait"><h2>${$t('Живой бой')}</h2>
    <div class="dw-pulse" aria-hidden="true">${ICON.bolt}</div>
    <p>${$t('Ждём, когда')} <b>${esc(r.nick)}</b> ${$t('примет вызов')}</p>
    <small class="dw-left">${$t('осталось {0} с', duelLeft(r.expiresAt))}</small>
    <button class="btn block" data-a="duelCancel">${$t('Отменить вызов')}</button></div>`);
  clearInterval(S.duelWaitT);
  S.duelWaitT = setInterval(duelWaitTick, 1200);
}
function stopDuelWait() { S.duelWait = null; clearInterval(S.duelWaitT); }
async function duelWaitTick() {
  const w = S.duelWait;
  if (!w) { clearInterval(S.duelWaitT); return; }
  if (!$('#overlay .duel-wait')) { stopDuelWait(); api('duel/cancel', {}, { silent: true }).catch(() => {}); return; } // окно закрыли — вызов отменён
  const left = $('#overlay .dw-left');
  if (left) left.textContent = `${$t('осталось {0} с', duelLeft(w.until))}`;
  let r;
  try { r = await api('duel/status', {}, { silent: true }); } catch { return; }
  if (S.duelWait !== w || r.state === 'wait') return;
  stopDuelWait();
  closeSheet();
  if (r.state === 'battle') { fx.notifyHaptic('success'); openBattle(r.battle, true); }
  else toast(r.state === 'declined' ? $t('Вызов отклонён') : $t('Друг не ответил — вызов истёк'));
}

function startDuelInbox() {
  clearInterval(S.duelInboxT);
  S.duelInboxT = setInterval(duelInboxTick, DUEL_INBOX);
  setTimeout(duelInboxTick, 1500);
}
async function duelInboxTick() {
  if (document.hidden || S.battle || S.duelWait || S.duelIn || S.openingPack || tut.isBlocking?.() || $('#overlay .sheet')) return;
  const room = worldChat.room(); // комната общего чата: в ответе — последнее чужое сообщение в ней (точка на значке)
  let r;
  try { r = await api('duel/inbox', { room }, { silent: true }); } catch { return; }
  if (typeof r?.world === 'number') worldChat.news(r.world, room);
  if (typeof r?.gchat === 'number') gd.unread(r.gchat, r.gment); // тем же опросом — непрочитанное в чате гильдии
  if (r?.mail) mailSync(r.mail); // и почта (20.11.2026): подарок пришёл, пока игрок в игре
  const inv = r?.invite;
  const taken = !!(S.battle || S.duelWait || $('#overlay .sheet'));
  // и вызов на доске гильдии: метка на вкладке — всегда, окно — если экран свободен и нет вызова от друга
  gd.duelNews(r?.gduel || null, taken || !!inv);
  if (r?.gwait) gd.duelWait(); // сам стою в вызове гильдии, а бой не жду (игру перезапускали) — ждать снова
  if (!inv || taken) return;
  const key = `${inv.from}:${inv.expiresAt}`;
  if (S.duelSeen === key) return; // этот вызов уже показывали (окно смахнули — значит, «не сейчас»)
  S.duelSeen = key;
  S.duelIn = inv;
  openSheet(`<div class="duel-in"><h2>${$t('Вызов на живой бой')}</h2>
    ${inv.avatar || inv.photo ? `<div class="di-ava">${playerAva({ id: inv.from, photo: inv.photo, avatar: inv.avatar, avatarAlt: inv.avatarAlt })}</div>` : ''}
    <p><b>${esc(inv.nick)}</b> ${$t('вызывает тебя на живой бой')}</p>
    <small class="muted">${$t('сила команды {0} · без трофеев и наград', fmt(inv.power))}</small>
    <small class="di-left">${$t('ответить — {0} с', duelLeft(inv.expiresAt))}</small>
    <div class="btns"><button class="btn" data-a="duelDecline">${$t('Отказаться')}</button><button class="btn primary" data-a="duelAccept">${$t('Принять')}</button></div></div>`);
  snd.sfx('gift');
  fx.notifyHaptic('success');
  clearInterval(S.duelInT);
  S.duelInT = setInterval(() => {
    const el = $('#overlay .di-left');
    if (!el || S.duelIn !== inv) { clearInterval(S.duelInT); if (S.duelIn === inv) S.duelIn = null; return; }
    const left = duelLeft(inv.expiresAt);
    el.textContent = `${$t('ответить — {0} с', left)}`;
    if (!left) { clearInterval(S.duelInT); S.duelIn = null; closeSheet(); toast($t('Вызов истёк')); }
  }, 1000);
}

// ---------------------------------------------------------------- эмоции в бою
// Картинки-реакции проводницы (visuals/emotes/<id>.webp; список — EMOTES в server/config.js), как в Clash Royale.
// Кнопка — слева у своего запаса; по нажатию над ней открывается лоток с восемью эмоциями. Своя эмоция всплывает над
// кнопкой, эмоция соперника — под его именем. В живом бою соперник её видит: battle/emote кладёт эмоцию в бой, его
// клиент забирает её опросом pvp/poll (в свой ход — запросом emoOnly). Бот иногда отвечает (reply); команда
// настоящего игрока, за которую ходит ИИ, не отвечает — её хозяина в бою нет. «Без эмоций соперника» помнит устройство.
// Слой .b-emo живёт в #battle рядом с .b-host и не пересобирается вместе с полем.
const EMO_IDS = ['hi', 'laugh', 'wow', 'thumb', 'kiss', 'cry', 'angry', 'shock', 'clown', 'dislike'];
// Наборы эмодзи акций (26.11.2026, EMOTE_PACKS в cosmetics.js; «Сладкая тьма» — проводница в готическом наряде): прислать —
// только из своих наборов (me.profile.emotes, сервер проверяет — game/looks.js emoteOk), показать — любые (чужая эмоция в бою и
// стикер в чате). Голос — свои файлы sounds/emotes/<id>.mp3 (с 26.11.2026, голос Zoe, как у прежних; до этого — прежние
// файлы через EMO_VOICE_OF: «и озвучку давай сделаем другую для этих эмодзи»)
const EMO_PACK_IDS = Object.values(EMOTE_PACKS).flatMap((p) => p.ids);
const EMO_ALL = [...EMO_IDS, ...EMO_PACK_IDS];
const emoPacks = () => (S.me?.profile?.emotes || []).filter((k) => Object.hasOwn(EMOTE_PACKS, k));
const emoMine = () => [...EMO_IDS, ...emoPacks().flatMap((k) => EMOTE_PACKS[k].ids)];
const EMO_VOICE_OF = {}; // эмодзи набора без своего голоса → голос прежней эмодзи (id → id прежней)
const emoVoice = (id) => EMO_VOICE_OF[id] || id;
// Колода (вкладка «Эмодзи» в «Коллекции», 26.11.2026, хозяин игры: «…как в клеш рояле чтобы можно было выбирать до 8 эмодзи
// активными»): в лотке боя и чата — только она. me.profile.emoDeck — своя или по умолчанию (сервер, game/looks.js emoDeckOf)
const EMO_DECK_MAX = 8;
const emoDeck = () => { const d = (S.me?.profile?.emoDeck || []).filter((id) => EMO_ALL.includes(id)); return d.length ? d : EMO_IDS.slice(0, EMO_DECK_MAX); };
const EMO_COOLDOWN = 1800, EMO_MUTE_KEY = 'uwuEmoMute';
const emoName = (id) => ({ hi: $t('Привет'), laugh: $t('Смех'), wow: $t('Восторг'), thumb: $t('Класс'), kiss: $t('Поцелуй'), cry: $t('Слёзы'), angry: $t('Обида'), shock: $t('Шок'), clown: $t('Клоун'), dislike: $t('Дизлайк'),
  'goth-hi': $t('Привет'), 'goth-giggle': $t('Хи-хи'), 'goth-heart': $t('Сердечко'), 'goth-boo': $t('Бу!'), 'goth-tears': $t('Слёзки'), 'goth-pout': $t('Обида'),
  'teyvat-hi': $t('Привет'), 'teyvat-giggle': $t('Хи-хи'), 'teyvat-heart': $t('Сердечко'), 'teyvat-boo': $t('Бу!'), 'teyvat-tears': $t('Слёзы'), 'teyvat-pout': $t('Дуется') })[id] || '';
const emoMuted = () => { try { return localStorage.getItem(EMO_MUTE_KEY) === '1'; } catch { return false; } };
// Живые стикеры (15.11.2026, хозяин игры: «анимации стикеров в бою ... в килинге 4.0»): visuals/emotes/anim/<id>.avif —
// ролик Kling 4.0, вырезанный с зелёного (tools/emote-anim.py): анимированный AVIF с прозрачностью (~100 КБ; WebP того же
// вида — 1,2 МБ), тень запечена в кадры, первый кадр ложится на статичный стикер. Грузятся заранее — через 4 с после
// открытия боя и при открытии лотка; не загрузился (нет AVIF, нет сети) — всплывает статичный, как раньше. В лёгком
// режиме, при экономии трафика и «меньше движения» — только статичные. Сменил ролики — подними EMO_ANIM_V.
// С 15.11.2026 (хозяин игры: «можно покороче анимации сделать, ускорить, и озвучка чтоб попадала под анимацию») стикер
// идёт в 1,5 раза быстрее — 1,72 с вместо 2,58, всё движение на месте (36 к/с), и на экране 2,1 с вместо 2,5 (.emo-pop.live
// в battle.css): играет один раз и стоит на последней позе, пока уходит. Файл держим целиком (Blob), и на каждый показ —
// свой адрес blob: — по прежнему адресу браузер продолжил бы ролик с того кадра, где он был, а голос ставится от начала.
const EMO_ANIM = new Set(EMO_ALL), EMO_ANIM_V = 3;
// Голос — на действие стикера: через сколько мс после появления живого стикера он вступает; меньше нуля — голос с этого
// места файла (у клоуна в начале тихий вдох). Подобрано по кадрам стикера и громкости голоса (стенд Claude,
// scenes/emo/sync.py, xcorr.py): «хмф» — на резкий поворот головы, «чмок» — на вылет сердечка, всхлип — на рыдание,
// «м-хм» — на палец вверх, хохот — на запрокинутую голову. Клоун и дизлайк («чуть не попадает, мб взять другие анимации»)
// пересняты под свой голос: клоун тычет пальцем и хихикает, подпрыгивая плечами, — смешки (голос с 0,65 с файла) встают на
// подскоки 0,17, 0,34 и 0,53 с; дизлайк сразу тянет «бу-у» губами трубочкой с пальцем вниз — голос с начала. Статичный —
// голос сразу.
const EMO_VOICE_AT = { hi: 100, laugh: 0, wow: 0, thumb: 100, kiss: 140, cry: 300, angry: 560, shock: 0, clown: -650, dislike: 0,
  // «Сладкая тьма» (26.11.2026; по кадрам стикеров, scratchpad goth; голоса свои — tools/prompts/emote-voices.md): «Hellooo!» —
  // машет с 0,11 с; «Ohohoho!» — «хо-хо-хо» на подскоки 0,47–0,81 с; «Love you!» — на вылет сердечка (0,56 с); «Boo!» — сразу;
  // «Nooooo...» — рыдает с 0,53 с; «Hmph!» — на взмах волос (0,53–0,64 с), «Baka!» — когда смотрит обратно
  'goth-hi': 100, 'goth-giggle': 200, 'goth-heart': 250, 'goth-boo': 80, 'goth-tears': 300, 'goth-pout': 450,
  // «Дары Тейвата» (04.12.2026; по кадрам стикеров и громкости голоса — scenes/emo/teyvat, sync_look.py в scratchpad): Райдэн
  // «Hello!» — машет с 0,1 с; Мавуика «Love ya!» — на сердечко ближе к нам (0,2–0,35 с); Яэ «Hehehe~» — смеётся с 0,15 с;
  // Арлекино «Boo!» — на рывок вперёд (0,55–0,7 с), смешок успевает до ухода стикера (голос гаснет с ним, emoDrop); Навия —
  // рыдает с 0,1 с (плач длиннее стикера — его конец гаснет); Клоринда «Hmph!» — на поворот головы (0,6–0,9 с)
  'teyvat-hi': 100, 'teyvat-giggle': 150, 'teyvat-heart': 100, 'teyvat-boo': 400, 'teyvat-tears': 100, 'teyvat-pout': 450 };
const emoAnimSrc = (id) => `/visuals/emotes/anim/${id}.avif?v=${EMO_ANIM_V}${EMOTE_V[id] ? `.${EMOTE_V[id]}` : ''}`; // перерисованный — своя версия (EMOTE_V)
const emoAnim = { ready: new Map(), load: {} }; // id -> Blob; загрузки в пути
function emoAnimLoad(ids) {
  if (fx.loopOff()) return Promise.resolve();
  return Promise.all(ids.filter((id) => EMO_ANIM.has(id) && !emoAnim.ready.has(id)).map((id) => (emoAnim.load[id] ||= fetch(emoAnimSrc(id))
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => blob && new Promise((ok) => { // браузер, который этот AVIF не прочтёт, получит статичный
      const url = URL.createObjectURL(blob), im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); emoAnim.ready.set(id, blob); ok(); };
      im.onerror = () => { URL.revokeObjectURL(url); ok(); };
      im.src = url;
    }))
    .catch(() => {})
    .finally(() => { delete emoAnim.load[id]; }))));
}
const emoLayer = () => $('#battle .b-emo');
// кнопка в разметке поля (renderBattle): в обучении её нет — там на экране только то, о чём идёт речь
const emoBtnHtml = (b) => (b.opp?.tutorial || b.watch ? '' : `<button class="emo-btn" data-a="emoToggle" aria-label="${$t('Эмоции')}"><img src="/visuals/emotes/hi.webp?v=1" alt="" width="64" height="64"></button>`);
// где всплывать: своя — над кнопкой, соперника — под верхней строкой с его именем
function emoPlace() {
  const layer = emoLayer(), btn = $('#battle .emo-btn'), top = $('#battle .b-top');
  if (!layer) return null;
  if (btn) layer.style.setProperty('--emo-b', `${Math.round(innerHeight - btn.getBoundingClientRect().top + 6)}px`);
  if (top) layer.style.setProperty('--emo-t', `${Math.round(top.getBoundingClientRect().bottom + 10)}px`);
  return layer;
}
function emoClose() { emoLayer()?.querySelector('.emo-tray')?.remove(); }
// Стикер на месте who (свой / соперника) — один: новый убирает прежний вместе с его голосом, если тот ещё не вступил
const emoPops = {};
function emoDrop(el) {
  if (!el || el._gone) return;
  el._gone = true;
  el.remove();
  el._voice?.stop();
  if (el._url) URL.revokeObjectURL(el._url);
}
// over — поверх окна итога боя (эмоция бота на конец боя): слой #emo-over над всем, место то же — под шапкой боя
function emoShow(who, id, over = false) {
  let layer = emoPlace();
  if (!layer || !EMO_ALL.includes(id)) return;
  if (over) {
    let top = document.getElementById('emo-over');
    if (!top) { top = document.createElement('div'); top.id = 'emo-over'; top.className = 'b-emo'; document.body.append(top); }
    top.style.setProperty('--emo-t', layer.style.getPropertyValue('--emo-t'));
    layer = top;
  }
  emoDrop(emoPops[who]);
  const el = emoPops[who] = document.createElement('div');
  el.addEventListener('animationend', () => emoDrop(el));
  const still = () => { // статичный: голос сразу (sound.js; файл не успел — щелчок)
    el.className = `emo-pop ${who}`;
    el.innerHTML = `<img src="${emoteSrc(id)}" alt="${emoName(id)}" width="256" height="256">`;
    layer.append(el);
    el._voice = snd.emote(emoVoice(id));
  };
  const blob = fx.loopOff() ? null : emoAnim.ready.get(id);
  if (!blob) { still(); emoAnimLoad([id]); return; } // в следующий раз — живой
  // живой: на экран — когда готов первый кадр, голос — от этого момента
  const img = new Image(352, 380);
  img.alt = emoName(id);
  el._url = img.src = URL.createObjectURL(blob);
  el.className = `emo-pop ${who} live`;
  el.append(img);
  img.decode().then(() => {
    if (el._gone) return;
    layer.append(el);
    el._voice = snd.emote(emoVoice(id), (EMO_VOICE_AT[id] || 0) / 1000);
  }, () => {
    if (el._gone) return;
    URL.revokeObjectURL(el._url); el._url = null;
    still();
  });
}
// Стикер в чате гильдии (guild.js, ветка test) — тоже живой, как в бою (18.11.2026, хозяин игры: «а почему стикеры не
// анимированные»): тот же ролик из emoAnim. Новая картинка встаёт на место прежней, когда её первый кадр готов; у каждого
// показа — свой адрес blob: (по прежнему браузер продолжил бы ролик с того кадра, где он стоит); играет один раз и стоит на
// последней позе. Голос — в такт (EMO_VOICE_AT). Ролик ещё не загружен, лёгкий режим или «меньше движения» — статичный
// стикер и голос сразу, ролик грузится к следующему разу. voice: false — без голоса.
function emoLiveImg(img, id, voice = true) {
  const blob = img?.isConnected && EMO_ANIM.has(id) && !fx.loopOff() ? emoAnim.ready.get(id) : null;
  if (!blob) {
    if (EMO_ANIM.has(id) && !fx.loopOff()) emoAnimLoad([id]);
    return voice ? snd.emote(emoVoice(id)) : null;
  }
  const live = new Image(352, 380);
  live.alt = img.alt;
  live.className = 'live';
  live.draggable = false;
  live._url = live.src = URL.createObjectURL(blob);
  live.decode().then(() => {
    if (!img.isConnected) { URL.revokeObjectURL(live._url); return; }
    if (img._url) URL.revokeObjectURL(img._url);
    img.replaceWith(live);
    if (voice) snd.emote(emoVoice(id), (EMO_VOICE_AT[id] || 0) / 1000);
  }, () => {
    URL.revokeObjectURL(live._url);
    if (voice) snd.emote(emoVoice(id));
  });
  return null;
}
// эмоции соперника из ответа сервера: показываем только те, что новее виденных (после возврата в бой старые молчат)
function emoIncoming(list, quiet = false) {
  const b = S.battle;
  if (!b || !Array.isArray(list) || !list.length) return;
  if (S.emo?.id !== b.id) S.emo = { id: b.id, seen: 0, at: 0 };
  const fresh = list.filter((x) => x.n > S.emo.seen);
  if (!fresh.length) return;
  S.emo.seen = fresh[fresh.length - 1].n;
  if (!quiet && !emoMuted()) emoShow('opp', fresh[fresh.length - 1].e);
}
// Боты дразнятся сами (10.11.2026, «потоксичнее»): реагируют на бой эмоцией, как живой соперник — выбили твою тянку,
// твоё «Ослепительно», поражение. Только бот: команда живого игрока под управлением ИИ молчит (её хозяина в бою нет),
// в обучении, Испытаниях и живом бою с другом тоже. Не чаще раза в 5 с и не больше шести за бой; конец боя — без паузы.
// Выключенные «эмоции соперника» глушат и это.
const TAUNTS = {
  myKo: [['clown', 'laugh'], 0.6, 450],         // выбили твою тянку
  botKo: [['cry', 'angry', 'shock'], 0.45, 450], // ты выбила их
  myCrit: [['shock', 'angry'], 0.4, 750],       // твоё «Ослепительно»
  botCrit: [['laugh', 'clown'], 0.35, 750],     // их «Ослепительно»
  botWin: [['clown', 'laugh'], 0.85, 250],
  botLose: [['dislike', 'cry'], 0.75, 250],
};
function botTaunt(kind) {
  const b = S.battle;
  if (!b || b.opp?.kind !== 'bot' || b.opp.tutorial || emoMuted()) return;
  const [ids, chance, wait] = TAUNTS[kind];
  const end = kind === 'botWin' || kind === 'botLose', now = Date.now();
  if (S.taunt?.id !== b.id) S.taunt = { id: b.id, n: 0, at: 0 };
  if (S.taunt.n >= 6 || (!end && now - S.taunt.at < 5000) || Math.random() > chance) return;
  S.taunt.n++; S.taunt.at = now;
  const e = ids[Math.floor(Math.random() * ids.length)];
  setTimeout(() => { if (S.battle?.id === b.id) emoShow('opp', e, end); }, wait + Math.random() * 400);
}
async function emoSend(id) {
  const b = S.battle;
  if (!b || !emoMine().includes(id)) return;
  if (S.emo?.id !== b.id) S.emo = { id: b.id, seen: 0, at: 0 };
  emoClose();
  if (Date.now() - S.emo.at < EMO_COOLDOWN) return;
  S.emo.at = Date.now();
  emoShow('mine', id);
  haptic('light');
  const btn = $('#battle .emo-btn');
  btn?.classList.add('wait');
  setTimeout(() => $('#battle .emo-btn')?.classList.remove('wait'), EMO_COOLDOWN);
  try {
    const r = await api('battle/emote', { battleId: b.id, e: id }, { silent: true });
    if (r?.reply && S.battle === b && !emoMuted()) setTimeout(() => { if (S.battle === b) emoShow('opp', r.reply); }, 900 + Math.random() * 900);
  } catch {}
}
// лоток: колода (до восьми, четыре в ряд) и «Без эмоций соперника»
function emoTrayFill(tray) {
  const ids = emoDeck();
  emoAnimLoad(ids);
  tray.classList.add('deck');
  tray.innerHTML = ids.map((id) => `<button class="emo" data-a="emoSend" data-e="${id}" aria-label="${emoName(id)}"><img src="${emoteSrc(id)}" alt="" width="256" height="256" draggable="false"></button>`).join('')
    + `<button class="emo-mute" data-a="emoMute" aria-pressed="${emoMuted()}"><i></i>${$t('Без эмоций соперника')}</button>`;
}
function emoToggle() {
  const layer = emoPlace();
  if (!layer) return;
  if (layer.querySelector('.emo-tray')) { emoClose(); return; }
  const tray = document.createElement('div');
  tray.className = 'emo-tray';
  emoTrayFill(tray);
  layer.append(tray);
  // нажатие мимо лотка закрывает его
  setTimeout(() => addEventListener('pointerdown', function away(e) {
    if (!tray.isConnected) { removeEventListener('pointerdown', away, true); return; }
    if (tray.contains(e.target) || e.target.closest?.('.emo-btn')) return;
    removeEventListener('pointerdown', away, true);
    emoClose();
  }, true), 0);
}

// Ходы соперника: пока ходит он, раз в секунду — новые события боя с номера b.seq; в свой ход и пока идёт анимация —
// только эмоции соперника (emoOnly), чтобы они приходили сразу, а не к концу хода. В бою 2 на 2 события спрашиваются
// и в свой ход: он общий, и ходы напарника приходят тем же опросом. Пока опрос событий в пути, его обещание лежит в
// S.pvpP — свой ход его дожидается (act), чтобы одни и те же события не проигрались дважды.
// ---------- смотреть чужой бой гильдии (19.11.2026, разбор чата, п. 12) ----------
// Участник гильдии, который сам не в бою, открывает с карточки «бой идёт» тот же экран боя без своих ходов: внизу —
// сторона позвавшего, кнопок хода, автобоя и эмоций нет; события — опросом guild/duel/watch с номера seq (сервер
// game/duel.js watch). Конец боя — окно «Бой окончен» с победителем и «В чат».
// С 19.11.2026 (вторая пачка разбора вкладки «Битва», п. 8) так же смотрят атаку своего в битве гильдий: kind 'gwar' —
// запрос guild/war/watch (game/guild-war.js warWatch), в его ответе watch.gwar; в конце — «К битве» и очки гильдии.
const watchApi = (b) => (b?.watch?.gwar ? 'guild/war/watch' : 'guild/duel/watch');
async function watchBattle(bid, kind = 'duel') {
  if (S.battle) return;
  let data;
  try { data = await api(kind === 'gwar' ? 'guild/war/watch' : 'guild/duel/watch', { bid }); } catch { return; }
  if (S.battle) return;
  await openBattle(data, false);
  if (data.result) watchResult(data);
}
function startWatch() {
  clearInterval(S.pvpT);
  S.pvpP = null;
  S.pvpT = setInterval(watchTick, DUEL_POLL);
}
async function watchTick() {
  const b = S.battle;
  if (!b?.watch || b.result) { clearInterval(S.pvpT); return; }
  if (S.pvpBusy || S.animating) return;
  S.pvpBusy = true;
  try {
    const data = await api(watchApi(b), { bid: b.id, since: b.seq ?? 0 }, { silent: true });
    if (S.battle !== b) return;
    if (data.events?.length) {
      if (!(await playEvents(data.events, data))) return;
      if (data.result) watchResult(data);
    } else if (data.turnStartedAt !== b.turnStartedAt) { S.battle = data; render(); }
  } catch {
    // боя больше нет (его удалили, игрок вышел из гильдии) — экран закрывается
    if (S.battle === b) { clearInterval(S.pvpT); toast($t('Бой больше не показать')); closeBattle(); }
  } finally { S.pvpBusy = false; }
}
function watchResult(data) {
  clearInterval(S.pvpT);
  const w = data.watch, win = !!data.result?.win; // win — со стороны позвавшего (A)
  const W = (win ? w.a : w.b).join(' & '), L = (win ? w.b : w.a).join(' & ');
  const why = { jury: $t('решение жюри'), surrender: $t('сдача'), afk: $t('три пропуска хода') }[data.result?.reason] || '';
  const g = w.gwar ? data.result?.gwar : null; // атака в битве гильдий: сколько очков она принесла
  openSheet(`<div class="result ux-watch-res"><h2>${$t('Бой окончен')}</h2>
    <div class="ux-watch-w"><i class="ux-g-crown">${ICON.crown || '👑'}</i><b>${esc(W)}</b></div>
    <p class="muted">${$t('победа над {0}', esc(L))}${why ? ` · ${why}` : ''}</p>
    ${g ? `<p class="ux-watch-gw">${$t('{0}: +{1} очков гильдии · выбито {2} из 5', esc(w.a.join(' & ')), g.pts, g.kos)}</p>` : ''}
    <div class="btns"><button class="btn primary ux-slash ux-hot" data-a="watchOut"><span>${w.gwar ? $t('К битве') : $t('В чат')}</span></button></div></div>`);
}

function startPvp() {
  clearInterval(S.pvpT);
  S.pvpP = null;
  S.pvpT = setInterval(pvpTick, DUEL_POLL);
}
async function pvpTick() {
  const b = S.battle;
  if (!b?.pvp || b.result) { clearInterval(S.pvpT); return; }
  if (S.pvpBusy) return;
  if (S.animating || (!b.duo && b.state.status === 'active' && b.state.active === 'A')) { // свой ход — ходов соперника ждать нечего
    S.pvpBusy = true;
    let over = false;
    try { const d = await api('pvp/poll', { battleId: b.id, emoOnly: true }, { silent: true }); if (S.battle === b) { emoIncoming(d?.emo); over = !!d?.over; } } catch {} finally { S.pvpBusy = false; }
    // …кроме одного: соперник сдался в мой ход (20.11.2026). Сервер говорит об этом в лёгком ответе (over) — тогда итог
    // забирает обычный опрос ниже; раньше игрок «ходил» в оконченном бою, пока не сходит или не выйдет время хода
    if (!over || S.animating || S.battle !== b || b.result) return;
  }
  S.pvpBusy = true;
  const run = pvpPull(b);
  S.pvpP = run;
  try { await run; } finally { S.pvpBusy = false; if (S.pvpP === run) S.pvpP = null; }
}
async function pvpPull(b) {
  try {
    const data = await api('pvp/poll', { battleId: b.id, since: b.seq ?? 0 }, { silent: true });
    if (S.battle !== b) return;
    emoIncoming(data.emo);
    if (data.events?.length) {
      if (!(await playEvents(data.events, data))) return;
      if (data.result) showResult(data.result);
    } else if (data.turnStartedAt !== b.turnStartedAt) S.battle = data;
  } catch {}
}

// Просмотр живых стикеров (?scene=emotes): открывается твой бой, и стикеры всплывают по очереди — свой и соперника —
// с голосом, как в настоящем бою (голос на действии — EMO_VOICE_AT). Ход не идёт: таймер стоит, на сервер ничего не
// уходит. Круг повторяется.
async function demoEmotes() {
  const b = await demoBattle();
  await openBattle(b, false);
  clearInterval(S.timer);
  S.animating = true;
  // свои наборы акций — тоже (26.11.2026); &pack=goth — только этот набор
  const pk = new URLSearchParams(location.search).get('pack');
  const ids = pk && EMOTE_PACKS[pk] ? EMOTE_PACKS[pk].ids : emoMine();
  await Promise.all([emoAnimLoad(ids), sleep(1200)]);
  for (let round = 0; round < 20; round++) {
    for (const [k, id] of ids.entries()) {
      if (S.battle !== b) return; // вышли из боя
      emoShow((k + round) % 2 ? 'opp' : 'mine', id);
      await sleep(2500);
    }
  }
}

// Просмотр заставки босса (?scene=boss-<id>): владения, карта, приём и правило — без боя. Текст приёма и правило сервер
// отдаёт только у босса дня; у остальных — одно название приёма.
async function demoBossIntro(id) {
  const c = S.CARDS[id];
  fx.bossIntroWarm?.(id);
  const tv = await api('trials', {}, { silent: true }).catch(() => null);
  const today = tv?.queen?.id === id ? tv.queen : null;
  const mv = today?.move || (tv?.week || []).find((w) => w.id === id)?.move || {};
  fx.bossIntro?.({ id, name: esc(c.name), card: cardHtml(id, { noVerse: true, big: true, preview: true }), step: `${$t('Испытание {0}', STEP_R[0])}`,
    move: esc(mv.name || ''), moveText: esc(mv.text || ''), rule: esc(today?.rule?.text || '') });
}

// Звук в браузере включается только с первого нажатия — просмотры со звуком ждут его, иначе первые звуки пропадут
function withSound(fn) {
  toast($t('Нажми на экран — покажу со звуком'));
  addEventListener('pointerdown', () => setTimeout(fn, 150), { once: true, capture: true });
  addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); }, { once: true, capture: true }); // это нажатие — только старт
}

// Заставка «vs» (второй разбор 16.11.2026): реплика проводницы по соотношению сил (п. 6) — соперник заметно сильнее (больше
// 7%) — подбодрить, слабее — раззадорить, вровень — про стиль; сил нет — общие. И тема дня под подзаголовком (п. 8): её стиль
// и сколько таких тянок в команде (ids). Общие для боя (openBattle) и просмотра ?scene=vs
function vsCheer(myPw, oppPw) {
  const k = myPw > 0 && oppPw > 0 ? myPw / oppPw : 0;
  const lines = !k ? [$t('Покажи им красоту!'), $t('Сияй ярче всех!'), $t('Я в тебя верю!'), $t('Подиум твой!')]
    : k < 0.93 ? [$t('Будет жарко — держись!'), $t('Они сильнее — удиви их!')]
    : k > 1.07 ? [$t('Покажи им класс!'), $t('Сила на нашей стороне!')]
    : [$t('Силы равны — решит стиль!'), $t('Равный бой — сияй ярче!')];
  // на телефоне длинная реплика — в две строки: тире не должно уходить в начало второй («Равный бой / — сияй ярче!»),
  // пробел перед ним — неразрывный (код числом: запись через обратную черту с u инструменты превращают в сам знак)
  return lines[Math.floor(Math.random() * lines.length)].replace(/ — /g, `${String.fromCharCode(160)}— `);
}
function vsThemeChip(th, ids) {
  const sty = th && S.roster.styles?.[th.style];
  if (!sty) return '';
  const n = ids.filter((id) => S.CARDS[id]?.style === th.style).length;
  return `<span class="vs-theme st-${th.style}"><i><img src="/visuals/icons/style-${th.style}.webp?v=2" alt=""></i><span><b>${esc(th.name)}</b> · ${$t('{0} +15% Шарма', `<em>${esc(sty.label)}</em>`)}`
    + `<small>${$t('в команде: {0} из {1}', `<b>${n}</b>`, ids.length)}</small></span></span>`;
}
// Просмотр заставки «vs» без боя (?scene=vs), по кругу: та же vsIntro, что перед боем на арене, — твой капитан, сила, кубки,
// серия побед и тема дня; соперница — для показа: капитан Legendary из другого верса (&opp=<id карты> — своя), её сила —
// твоя × k (&k=1.2; без него — случайно 0,85…1,2, и реплика проводницы от раза к разу разная), &streak=N — серия на плашке.
// Боя нет: карты уходят вместе с заставкой, через 1,5 с она идёт снова. Ничего не начисляется, на сервер ничего не уходит
async function demoVs() {
  const qs = new URLSearchParams(location.search);
  const t = S.me.team || {}, ids = t.ids || [];
  const meId = S.CARDS[t.captain] ? t.captain : ids.find((id) => S.CARDS[id]);
  if (!meId) { toast($t('Собери команду из 5 тянок')); return; }
  const me = S.CARDS[meId], oppQ = qs.get('opp');
  const oppId = S.CARDS[oppQ] && !S.CARDS[oppQ].boss ? oppQ
    : Object.keys(S.CARDS).find((id) => { const c = S.CARDS[id]; return c.rarity === 'legendary' && !c.special && !c.boss && c.verse !== me.verse; });
  const opp = S.CARDS[oppId], streakQ = qs.get('streak');
  const streak = streakQ != null ? Math.max(0, Number(streakQ) || 0) : S.me.stats?.streak || 0;
  for (;;) {
    const myPw = S.me.power || 0, oppPw = Math.round(myPw * (Number(qs.get('k')) || 0.85 + Math.random() * 0.35));
    await fx.vsIntro(esc(S.me.nick), $t('Соперница'), {
      meCard: cardHtml(meId, { noVerse: true }), oppCard: opp ? cardHtml(oppId, { noVerse: true, unit: { beauty: Math.round(opp.base.beauty * 3), stars: 2 } }) : '',
      meArt: me.art?.img || '', oppArt: opp?.art?.img || '', meRarity: me.rarity, oppRarity: opp?.rarity || '',
      mePowerN: myPw, oppPowerN: oppPw, mePower: fmt(myPw), oppPower: fmt(oppPw),
      meTro: fmt(S.me.trophies || 0), oppTro: fmt(Math.max(0, Math.round((S.me.trophies || 0) * (0.94 + Math.random() * 0.12)))),
      meAva: playerAva(myAva()), oppAva: opp ? playerAva({ avatar: oppId }) : '', meTitle: esc(S.me.profile.titleName || ''),
      meChamp: !!S.me.champ, oppChamp: qs.get('champ') === 'opp',
      sub: $t('{0} · подготовка к бою', esc(S.me.island?.name || $t('Арена'))), cheer: vsCheer(myPw, oppPw),
      chip: vsThemeChip(S.me.theme, ids), meStreak: streak, streakHot: streak >= (S.roster.trophies?.streakFrom || 3) });
    await new Promise((r) => setTimeout(r, 1500));
  }
}

// Просмотр итога боя (?scene=result-win | result-loss): бой-заглушка из своей команды и вклад бойцов — первая с уроном и
// лечением (в «Звезде боя» две строки показателей), трофеи ±, награды как за обычный бой; ничего не начисляется и не уходит на сервер.
function demoResult(win) {
  const team = (S.me.team?.ids || []).slice(0, 5);
  S.battle = { demo: true, state: { sides: { A: { units: team.map((id) => ({ id, name: S.CARDS[id]?.name || id })) } } } };
  S.dmgBy = { 0: 4898, 1: 2140 }; S.healBy = { 0: 1200, 2: 2600 }; S.blockBy = { 3: 900 };
  const delta = win ? 24 : -18;
  // &chest=1 — эта победа открыла сундук подиума: сначала его сцена, в итоге — «Награда получена»
  // искры — как настоящие на первых островах (config REWARDS с 26.11.2026: 40 за победу, сундук — 75)
  const chest = win && new URLSearchParams(location.search).get('chest') ? { iskry: 75, shards: [] } : null;
  showResult({ win, reason: 'ko', trophies: S.me.trophies, trophiesDelta: delta, iskry: win ? 40 : 0, xp: win ? 20 : 8, pass: win ? 20 : 8, rewardedLeft: 5, chest });
}
// Просмотр наград (?scene=chest | podium | buy): сундук дня с полётом искр в кошелёк, сундук подиума после боя,
// покупка набора искр — со всеми звуками; ничего не начисляется.
async function demoReward(kind) {
  const wallet = $('.wallet .chip-iskry');
  if (kind === 'chest') {
    await fx.chestOpen({ icon: RWS(150), text: $t('+150 искр'), label: $t('Сундук дня'), cheer: $t('Завтра будет ещё!') });
    claimFx({ left: innerWidth / 2 - 40, top: innerHeight * 0.6, width: 80, height: 40 }, { iskry: 150 });
  } else if (kind === 'podium') {
    // как настоящий сундук (config REWARDS.chest с 26.11.2026: 3 крутки и 75 искр); другое число карт — &n=1…4, свои редкости —
    // &r=epic,mythic
    const qs = new URLSearchParams(location.search);
    const want = (qs.get('r') || '').split(',').filter((r) => S.roster.rarity?.[r]).slice(0, 4);
    const nn = Math.max(1, Math.min(4, Number(qs.get('n')) || 3));
    const ids = want.length ? want.map((r) => Object.keys(S.CARDS).find((id) => S.CARDS[id].rarity === r && !S.CARDS[id].special)).filter(Boolean)
      : Object.keys(S.CARDS).filter((id) => S.me.cards[id]?.unlocked).slice(0, nn);
    await fx.podiumChest({ iskry: 75, iskryIcon: ICON.sparkN(75), sparkIcon: ICON.spark, wallet: { to: S.me.iskry + 75 }, loot: ids.map((id, k) => ({ html: cardHtml(id, { noVerse: true, preview: true }), rarity: S.CARDS[id].rarity, verse: S.CARDS[id].verse, text: k ? `+${k + 1}` : $t('новая') })) });
  } else {
    await fx.purchaseScene({ img: '/visuals/stars/p500.webp?v=3', title: $t('Набор искр'), sub: $t('Искры уже в кошельке'), iskry: 500, target: wallet?.getBoundingClientRect() || null });
  }
}

// Ходить больше нечем: кончилось Вдохновение или все уже сходили (в бою 2 на 2 — своё Вдохновение и свои тянки).
// Возвращает подпись; пусто — ходить ещё можно, ход не мой или уже сделан.
function stuckText(st) {
  if (st.status !== 'active' || st.active !== 'A' || duoDone(st)) return '';
  const A = st.sides.A;
  const e = myEnergy(st);
  const hasRes = A.reserve.some((i) => A.units[i].alive && myUnit(st, A.units[i]));
  const can = A.field.filter((i) => i !== null).map((i) => A.units[i]).filter((u) => u.alive && myUnit(st, u) && !u.acted && !u.away && !(u.thrall > 0));
  // есть Вдохновение — удар или замена; нет — только способность, которая ничего не стоит («Заначка»)
  const canDo = can.some((u) => (e > 0 && (!idle(u) || hasRes)) || [0, 1].some((k) => abState(st, u, k)?.ok));
  if (canDo) return '';
  return e > 0 ? $t('Все уже сходили — ход завершается') : $t('Вдохновение кончилось — ход завершается');
}
// Если ходить больше нечем — завершаем ход сами.
function maybeAutoEnd() {
  const b = S.battle;
  if (!b || b.result || S.autoBattle) return;
  const text = stuckText(b.state);
  if (!text) return;
  const turn = b.state.turn;
  S.caption = text;
  renderBattle();
  // В бою 2 на 2 за эти 0,9 с бой может обновиться ходом напарника (опрос) — тогда смотрим заново, а не бросаем.
  setTimeout(() => {
    const cur = S.battle;
    if (cur && (cur === b || (b.duo && cur.id === b.id && !cur.result && stuckText(cur.state))) && cur.state.turn === turn && cur.state.active === 'A'
      && !S.animating && !S.autoBattle && !$('#overlay .sheet')) act({ type: 'end' });
  }, 900);
}

function unitEl(side, i) { return document.querySelector(`#battle .unit[data-s="${side}"][data-u="${i}"]`); }
function miniEl(side, i) { return document.querySelector(`#battle .mini[data-s="${side}"][data-u="${i}"]`); } // карта в запасе
// место на подиуме по номеру, и пустое тоже: эффекту нужна точка, а не карта («Воскрешение», метеор в пустоту). В бою
// 2 на 2 своя сторона на экране переставлена — там место по номеру не ищем
function slotEl(side, slot) {
  if (S.shadow?.duo && side === 'A') return null;
  return document.querySelectorAll(`#battle .b-field[data-tut="${side === 'A' ? 'mine' : 'enemy'}"] > .unit`)[slot] || null;
}
// бойцы на подиуме одной стороны (для «Все взгляды на меня»)
function fieldEls(side) {
  const st = S.shadow || S.battle?.state;
  return st ? st.sides[side].field.filter((i) => i !== null).map((i) => unitEl(side, i)).filter(Boolean) : [];
}
// точки Вдохновения с from по to-1 (только свои — шкалы соперницы на экране нет), последние — первыми
// Накал (BATTLE.heat): на сколько процентов урон выше обычного на ходу n; в Испытаниях накала нет. 0 — ещё нет.
function heatPct(st, n) {
  const h = S.roster.battle?.heat;
  if (!h || st.trial || !n) return 0;
  return Math.round(h.step * Math.max(0, n - h.from + 1) * 100);
}

function pipEls(from, to, side) {
  if (side !== 'A') return [];
  const pips = [...document.querySelectorAll('#battle .energy i')];
  return pips.slice(Math.max(0, from), Math.max(0, to)).reverse();
}

function onUnitTap(side, i) {
  if (S.battle?.watch) return; // зритель не ходит
  const st = S.battle.state;
  if (S.animating) { S.fast = true; return; }
  if (S.autoBattle) return;
  if (st.status !== 'active' || st.active !== 'A' || duoDone(st)) return;
  const A = st.sides.A;
  // выбрана способность с целью: нажатие по цели применяет её; по сопернице не из целей — подсказка, почему нельзя
  if (S.sel !== null && abMode(S.mode) >= 0) {
    const me = A.units[S.sel], k = abMode(S.mode), s = abState(st, me, k), t = st.sides[side].units[i];
    if (s?.ok && s.tg && s.tg.side === side && s.tg.list.includes(t)) return act({ type: 'ability', u: me.i, k, target: i });
    if (side === 'B') { if (s?.A.target === 'enemy' && enemyTargetsOf(st).some((x) => x.taunt) && !t.taunt) toast($t('Сначала — тянка с провокацией')); return; }
  }
  if (side === 'A') {
    const me = S.sel !== null ? A.units[S.sel] : null;
    if (me && S.mode === 'skill' && me.role === 'muse') return act({ type: 'skill', u: me.i, target: i });
    const u = A.units[i];
    if (!u.alive || !A.field.includes(i) || u.away) return;
    if (u.thrall > 0) { toast($t('Её зачаровал главарь — в этот ход она не твоя')); return; } // Бездна, «Чары»
    if (!myUnit(st, u)) { toast($t('Это тянка напарника — ходи своими')); return; }
    S.sel = S.sel === i ? null : i;
    S.mode = null;
    if (S.sel !== null && !u.acted && !idle(u)) S.mode = 'attack';
    haptic('soft');
    renderBattle();
    if (S.sel !== null) tut.emit('unitSelected');
    return;
  }
  if (side === 'B' && S.sel !== null) {
    const me = A.units[S.sel];
    const t = st.sides.B.units[i];
    if (!enemyTargetsOf(st).includes(t)) { if (enemyTargetsOf(st).some((x) => x.taunt)) toast($t('Сначала — тянка с провокацией')); return; }
    if (S.mode === 'skill' && (me.role === 'star' || me.role === 'rebel')) return act({ type: 'skill', u: me.i, target: i });
    if (S.mode === 'attack' || !S.mode) return act({ type: 'attack', u: me.i, target: i });
  }
}

// ---------- подсказки по цифрам и значкам карты в бою ----------
// Разбор боя 16.11.2026: «не каждый новичок сразу поймёт разницу между показателями… добавил бы понятные подсказки при
// нажатии на характеристику». Обычное нажатие по карте выбирает тянку или бьёт, поэтому подсказка — по удержанию, как
// подробности карты в карточных играх: зажми цифру или значок — всплывёт, что это; удар или выбор при этом не случится.
// Строку «Зажми цифру на карте…» в панели второй разбор боя снял: у цифр теперь свои значки (Красота, Харизма).
const TIP_PARTS = '.bt, .st, .rl, .cap, .stars, .rt, .hp, .hpn, .hpc, .badges span';
function statTip(unit, part) {
  const st = S.shadow || S.battle?.state;
  const u = st?.sides[unit.dataset.s]?.units[Number(unit.dataset.u)];
  const c = u && S.CARDS[u.id];
  if (!c) return '';
  const R = S.roster;
  if (part.closest('.bt')) return $t('<b>Красота {0}</b> — общая сила тянки. Растёт со звёздами и прокачкой.', fmt(u.beauty));
  if (part.closest('.hp, .hpn')) return `${$t('<b>Харизма {0} из {1}</b> — здоровье в бою. Кончится — тянка уйдёт с подиума, выйдет запасная.', fmt(Math.max(0, u.hp)), fmt(u.maxHp))}${u.shield ? ` ${$t('<b>+{0}</b> — щит: примет удар первым.', fmt(u.shield))}` : ''}`;
  if (part.closest('.st')) {
    const s = u.style || c.style, strong = R.styles[s]?.beats, weak = Object.keys(R.styles).find((k) => R.styles[k].beats === s);
    return `${$t('<b>Стиль «{0}»</b>', esc(R.styles[s].label))}${strong ? ` · ${$t('сильнее против «{0}»', esc(R.styles[strong].label))}` : ''}${weak ? `, ${$t('слабее против «{0}»', esc(R.styles[weak].label))}` : ''}.`;
  }
  if (part.closest('.rl')) { const sk = R.skills[u.role]; return `${$t('<b>Роль «{0}»</b>', esc(R.roles[u.role]?.label || ''))}${sk ? ` · ${$t('навык «{0}»: {1}', esc(sk.name), esc(sk.text))}.` : ''}`
    + (u.alive && u.cd > 0 ? ` ${$t('Навык снова будет готов через {0} х.', u.cd)}` : unit.classList.contains('sk-ready') ? ` ${$t('Навык готов — хватает Вдохновения.')}` : ''); }
  if (part.closest('.cap')) { const au = R.auras?.[c.rarity]; return `${$t('<b>Капитан</b>')}${au?.text ? ` · ${esc(au.text)}` : ''}.`; }
  if (part.closest('.stars')) return $t('<b>{0}</b> — ступень прокачки тянки: каждая звезда прибавляет Красоту.', `${u.stars} ${pl(u.stars, 'звезда', 'звезды', 'звёзд')}`);
  if (part.closest('.rt')) return $t('<b>Редкость {0}</b>', esc(R.rarity[c.rarity].label));
  if (part.closest('.badges .tn')) return $t('<b>Провокация</b> — соперницы сначала бьют её.');
  if (part.closest('.badges .em')) return $t('<b>Смущена</b> — пропускает ход: её можно только заменить.');
  if (part.closest('.badges .sl')) return $t('<b>Спит</b> — пропускает ход. Любой урон её разбудит.');
  // прогноз удара у Харизмы цели и метка темы дня (второй разбор боя, п. 1 и 6); с 05.12.2026 — ещё что в прогнозе учтено
  // («Узы верса» Бездны, Луна, накал…) и почему удар не дойдёт
  const h = part.closest('.hpc');
  if (h) {
    if (h.classList.contains('no')) return HIT_WHY_TIP[h.dataset.why]?.() || '';
    const me = S.sel !== null ? st.sides.A.units[S.sel] : null, o = me && unit.dataset.s === 'B' ? hitOpts(me) : null;
    const pv = o ? hitPredict(st, me, u, o) : null;
    const mods = (pv?.mods || []).map((m) => HIT_MOD[m.k]?.(m.pct)).filter(Boolean).join(', ');
    const head = h.classList.contains('ko') ? $t('<b>Добьёт</b> — после этого удара она уйдёт с подиума.')
      : `${$t('<b>{0}</b> — столько примерно отнимет этот удар.', esc(h.textContent))}${h.classList.contains('up') ? ` ${$t('▲ — твой стиль сильнее её стиля.')}` : h.classList.contains('dn') ? ` ${$t('▼ — её стиль сильнее твоего.')}` : ''}`;
    return `${head}${mods ? ` ${$t('Учтено: {0}.', mods)}` : ''}${pv?.why ? ` ${HIT_WHY_FIRST[pv.why]()}` : ''}`;
  }
  return '';
}
// Запасная тянка крупно (второй разбор боя, п. 11): нажатие на маленькую карту запаса — над ней (у верхнего ряда — под ней)
// та же карта шире и её Харизма; закрывается следующим нажатием где угодно или сама через 3 с
function reservePeek(mini, side, i) {
  const st = S.shadow || S.battle?.state, u = st?.sides[side]?.units[i];
  document.getElementById('res-peek')?.remove();
  if (!u || !mini) return;
  const el = document.createElement('div');
  el.id = 'res-peek';
  el.innerHTML = `${cardHtml(u.id, { unit: u, noVerse: true })}<b class="rp-hp">${u.alive ? `${Math.max(0, u.hp)} / ${u.maxHp}` : $t('ушла с подиума')}</b>`;
  battleRoot().append(el);
  const r = mini.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, up = r.top - h - 10 > 8;
  el.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)))}px`;
  el.style.top = `${Math.round(up ? r.top - h - 10 : r.bottom + 10)}px`;
  const close = () => { el.remove(); removeEventListener('pointerdown', close, true); clearTimeout(t); };
  const t = setTimeout(close, 3000);
  setTimeout(() => addEventListener('pointerdown', close, true), 0);
}
function hideStatTip() { document.getElementById('stat-tip')?.remove(); }
function showStatTip(unit, part) {
  const html = statTip(unit, part);
  if (!html) return false;
  hideStatTip();
  const tip = document.createElement('div');
  tip.id = 'stat-tip';
  tip.innerHTML = html;
  battleRoot().append(tip);
  // над тем, что зажали (у верхнего ряда — под ним), по центру, не за краями экрана
  const r = part.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  const below = r.top - h - 12 < 8;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${below ? r.bottom + 10 : r.top - h - 10}px`;
  tip.classList.add(below ? 'below' : 'above');
  clearTimeout(tip._t); tip._t = setTimeout(hideStatTip, 4200);
  return true;
}
(() => {
  let t = 0, x = 0, y = 0, swallowUntil = 0;
  const cancel = () => clearTimeout(t);
  document.addEventListener('pointerdown', (e) => {
    hideStatTip();
    const part = e.target.closest?.(`#battle .unit ${TIP_PARTS.split(', ').join(', #battle .unit ')}`);
    if (!part) return;
    const unit = part.closest('.unit');
    x = e.clientX; y = e.clientY;
    cancel();
    t = setTimeout(() => { if (showStatTip(unit, part)) { swallowUntil = Date.now() + 900; haptic('soft'); } }, 380);
  }, true);
  document.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 9) cancel(); }, true);
  document.addEventListener('pointerup', cancel, true);
  document.addEventListener('pointercancel', cancel, true);
  // удержание закончилось подсказкой — это нажатие не выбирает тянку и не бьёт
  document.addEventListener('click', (e) => { if (Date.now() < swallowUntil && e.target.closest?.('#battle .unit')) { swallowUntil = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('#battle .unit')) e.preventDefault(); }, true);
})();

// ---------- награды значком: искры, билеты, карта на выбор ----------
const CHECK_SVG = '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
// подарок дня в Лавке (второй разбор магазина, п. 2): коробка с бантом
const GIFT_SVG = '<svg class="sv-gift" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8a1 1 0 0 1 1-1h7v4H3zM13 7h7a1 1 0 0 1 1 1v3h-8zM4.5 12.5H11V21H5.5a1 1 0 0 1-1-1zM13 12.5h6.5V20a1 1 0 0 1-1 1H13z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M12 6.6C10.6 3.8 7.5 3.4 7.6 5.2c.1 1.4 2.4 1.6 4.4 1.4zm0 0c1.4-2.8 4.5-3.2 4.4-1.4-.1 1.4-2.4 1.6-4.4 1.4z"/></svg>';
// значок награды картинкой (visuals/rewards): искры, билеты, сундуки, медали
// 16.11.2026: билеты, сундуки уровней, сердце Mythic и медали — из набора visuals/icons (Nano Banana Pro); искры и рамка — прежние
const RW_NEW = { iskra: 'iskra', iskry: 'iskry', 'ticket-std': 'ticket-std', 'ticket-verse': 'ticket-verse', 'chest-1': 'chest', 'chest-2': 'chest-epic', 'chest-3': 'chest-legendary', mythic: 'mythic-heart', medal: 'medal', 'medal-1': 'place-1', 'medal-2': 'place-2', 'medal-3': 'place-3' };
const RW = (n) => (RW_NEW[n] ? `<img class="rw-img ic-img" src="/visuals/icons/${RW_NEW[n]}.webp?v=2" alt="" width="160" height="160" decoding="async">`
  : `<img class="rw-img" src="/visuals/rewards/${n}.webp" alt="" width="128" height="128" decoding="async">`);
const RWS = (n) => RW(fx.sparkKey(n)); // искры по сумме: меньше 200 — одна, от 200 — три (fx.SPARK_BIG)
// Значки арены и наград из одного набора (16.11.2026, хозяин игры: «все что я выделил красным надо новые значки в нано банана про в
// нашем стиле строго»): Nano Banana Pro листами 4x2 по образцу нашего сундука, visuals/icons/<имя>.webp, 160 px; классы те же,
// что у прежних картинок наград (rw-img), — размеры в старых местах остаются. Как снято — tools/prompts/arena-lobby.md
const IC = (n) => `<img class="rw-img ic-img" src="/visuals/icons/${n}.webp?v=2" alt="" width="160" height="160" decoding="async">`;
// Награда значками — по частям, самое ценное первым (у островов наборы: искры и крутки, карта и крутки, искры и эссенция).
function rewardBadges(r) {
  const out = [];
  if (r.pick) {
    const c = fx.RARITY_COLOR[r.pick.rarity];
    const lbl = S.roster.rarity[r.pick.rarity].label;
    // pick.n — несколько тянок на выбор одной наградой (острова 12 и 13, 26.11.2026)
    out.push({ ic: r.pick.full ? ICON.cardOf(c) : IC(`shard-${r.pick.rarity}`), n: r.pick.full ? (r.pick.n > 1 ? `${lbl} ×${r.pick.n}` : lbl) : `×${r.pick.count || 1}`, t: r.pick.full ? $t('на выбор') : `${$t('оск. {0}', lbl)}`, rc: c });
  }
  if (r.ticketsVerse) out.push({ ic: IC('ticket-verse'), n: `×${r.ticketsVerse}`, t: $t('баннер') });
  if (r.ticketsStd) out.push({ ic: IC('ticket-std'), n: `×${r.ticketsStd}`, t: pl(r.ticketsStd, 'крутка', 'крутки', 'круток') });
  if (r.iskry) out.push({ ic: RWS(r.iskry), n: fmt(r.iskry), t: pl(r.iskry, 'искра', 'искры', 'искр') });
  if (r.essence) out.push({ ic: ICON.essence, n: fmt(r.essence), t: $t('эссенции') });
  return out.length ? out : [{ ic: RWS(0), n: '0', t: $t('искр') }];
}
const rewardBadge = (r) => rewardBadges(r)[0];

// ---------- ежедневный вход: дорожка подарков, 7-й день — джекпот ----------
// 16.11.2026, хозяин игры: «Сейчас награды выглядят немного блекло. Уже полученные дни я бы сделал ещё спокойнее, а завтрашнюю
// награду — заметнее. Седьмой день должен выглядеть как джекпот, особенно с двумя сундуками Legendary». Полученные — плоские и
// приглушённые, с тихой галочкой; завтрашний — с золотой каймой и меткой «завтра»; 7-й — золотая плитка с лучами и двумя
// золотыми сундуками Legendary. Стили — skin.css, «ежедневный вход». Сундук — rewards/chest-legendary.webp: первый золотой из
// Nano Banana вышел объёмным, с монетами и бликами («сундук иишно получился а у нас стиль 2д манга минимализм красота женственность
// не забывай»), этот перерисован по нашему сундуку (visuals/reward-chest.webp) — та же рисовка, золото, замок-сердечко и бантик.
// ?v=2: под ?v=1 на стенде успел полежать прежний
const JACKPOT_CHESTS = `${IC('chest-legendary')}${IC('chest-legendary')}`;
function loginPanel(m) {
  const L = m.login;
  const tiles = L.calendar.map((r, i) => {
    // после получения сервер сразу сдвигает idx на следующий день; после 7-го — на 1-й
    const st = i < L.idx || (!L.canClaim && L.idx === 0) ? 'done' : i === L.idx ? (L.canClaim ? 'now' : 'next') : 'soon';
    const b = rewardBadge(r);
    const last = i === L.calendar.length - 1;
    // разбор вкладок наград 16.11.2026, п. 3: у искр подписи «искр» нет — значок искры её и так говорит
    return `<div class="dl-day ${st} ${last ? 'grand' : ''} ${S.justLogin === i ? 'just' : ''}" style="--k:${i}${b.rc ? `;--rc:${b.rc}` : ''}"${st === 'now' ? ' data-a="loginClaim"' : ''}>
      <span class="dl-n">${last ? `${$t('День {0} · джекпот', i + 1)}` : `${$t('День {0}', i + 1)}`}</span>
      <i class="dl-ic${last ? ' dl-jack' : ''}">${last ? JACKPOT_CHESTS : b.ic}</i><b>${b.n}</b>${r.iskry && !last && rewardBadges(r).length === 1 ? '' : `<small>${b.t}</small>`}
      ${st === 'done' ? `<span class="dl-stamp">${CHECK_SVG}</span>` : ''}${st === 'now' ? $t('<span class="dl-today">сегодня</span>') : st === 'next' ? $t('<span class="dl-today tmr">завтра</span>') : ''}
    </div>`;
  }).join('');
  return `<div class="panel dl-panel">
      <h3>${$t('Ежедневный вход')} <small>${$t('день {0} из {1}', L.canClaim ? L.idx + 1 : L.idx || L.calendar.length, L.calendar.length)}</small></h3>
      <div class="dl-cal">${tiles}</div>
      ${L.canClaim ? (() => { const nb = rewardBadge(L.calendar[L.idx]); return `<button class="btn block gold dl-btn" data-a="loginClaim"><span>${$t('Забрать')}</span><span class="dl-btn-v">${nb.ic}${nb.n}${L.calendar[L.idx].iskry ? '' : ` ${nb.t}`}</span></button>`; })()
        : `<div class="dl-next">${IC('clock')}<span>${$t('Следующий подарок через')}</span><b>${fmtLeft(nextMskMidnight() - now())}</b></div>`}
    </div>`;
}

// ---------- задания дня: кольца прогресса, штамп «готово», бонус за все ----------
const TASK_IC = {
  battles: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 3l7 7-1.5 1.5L3 5zm16 0L13 10l1.5 1.5L21 5zM7.5 13.5l3 3-3.2 3.2a1.5 1.5 0 01-2.1 0l-.9-.9a1.5 1.5 0 010-2.1zm9 0l3.2 3.2a1.5 1.5 0 010 2.1l-.9.9a1.5 1.5 0 01-2.1 0l-3.2-3.2z"/><path fill="currentColor" d="M9 15l6-6 1.5 1.5-6 6z"/></svg>',
  skills: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l1.9 5.6L19.5 9l-5.6 1.9L12 16.5l-1.9-5.6L4.5 9l5.6-1.4zM18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9zM6 15l.7 2 2 .7-2 .7L6 20.5l-.7-2-2-.7 2-.7z"/></svg>',
  upgrade: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 3l7 7h-4.5v5h-5v-5H5zM8 17.5h8V20H8z"/></svg>',
  pull: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zm5 4.5l-1.2 3.3L7.5 12l3.3 1.2L12 16.5l1.2-3.3 3.3-1.2-3.3-1.2z"/></svg>',
};
// значки заданий нарисованы в Codex; новое задание без картинки покажет старый значок из TASK_IC
const TASK_IMG = { battles: 'icons/task-battles', skills: 'icons/task-skills', upgrade: 'icons/task-upgrade', pull: 'icons/task-pull' };
// куда ведёт «Перейти» у невыполненного задания (разбор вкладок наград 16.11.2026, п. 8): бои и навыки — к «На сцену!» на этой же
// странице (кнопка подсвечивается), прокачка — в коллекцию, пак — в крутки
const TASK_GO = { battles: 'fight', skills: 'fight', upgrade: 'collection', pull: 'gacha' };
// Задания дня. 16.11.2026, разбор экрана: «"Сыграй 5 боёв" показывает 5/5, а общий счётчик — 0/4. Если общий счётчик учитывает
// только забранные награды, нужно явно показать кнопку "Забрать +60" или подписать счётчик» — у выполненного задания кнопка
// «Забрать +60», счётчик в заголовке — «получено N/4», в строке бонуса «Выполнено» считает выполненные (прогресс), шкала бонуса —
// забранные (полные) и выполненные, но не забранные (обведённые). «Сундук и +200 искр должны сильнее мотивировать» — бонус
// золотой плашкой (skin.css, «задания дня»)
function tasksPanel(m) {
  const T = m.tasks;
  const madeN = T.list.filter((t) => t.claimed || t.progress >= t.goal).length;
  const rows = T.list.map((t, i) => {
    const p = Math.min(1, t.progress / t.goal);
    const ready = t.progress >= t.goal && !t.claimed;
    // разбор вкладок наград 16.11.2026, п. 8: невыполненное задание ведёт туда, где его делать («Перейти» — taskGo)
    return `<div class="tk ${t.claimed ? 'claimed' : ready ? 'ready' : 'todo'} ${S.justTask === t.id ? 'just' : ''}" style="--p:${p.toFixed(3)};--k:${i}"${ready ? ` data-a="taskClaim" data-id="${t.id}"` : !t.claimed && TASK_GO[t.id] ? ` data-a="taskGo" data-id="${t.id}"` : ''}>
      <i class="tk-ic">${TASK_IMG[t.id] ? `<img src="/visuals/${TASK_IMG[t.id]}.webp" alt="" width="128" height="128">` : TASK_IC[t.id] || TASK_IC.battles}${t.claimed ? `<b class="tk-ok">${CHECK_SVG}</b>` : ''}</i>
      <div class="grow"><div class="tk-t">${esc(t.text)}</div>
        <div class="tk-line"><span class="tk-bar"><i></i></span><span class="tk-p">${Math.min(t.progress, t.goal)}/${t.goal}</span></div></div>
      ${t.claimed ? $t('<span class="tk-stamp">готово</span>') : ready ? `<span class="tk-pill tk-claim"><span class="tk-cl-t">${$t('Забрать')}</span><span class="tk-cl-v">${RWS(t.reward)}+${t.reward}</span></span>` : TASK_GO[t.id] ? `<span class="tk-pill tk-go"><span class="tk-cl-t">${$t('Перейти')}</span><span class="tk-cl-v">${RWS(t.reward)}+${t.reward}</span></span>` : `<span class="tk-pill">${RWS(t.reward)}+${t.reward}</span>`}
    </div>`;
  }).join('');
  // п. 7, 9: в заголовке — когда новые задания и «Забрать всё» (все выполненные разом; бонус — если после этого забраны все)
  // вместо «получено N/4»: счётчик один — у бонуса
  const readyList = T.list.filter((t) => t.progress >= t.goal && !t.claimed);
  const allAfter = !T.allClaimed && T.list.every((t) => t.claimed || t.progress >= t.goal);
  const claimSum = readyList.reduce((s, t) => s + t.reward, 0) + (allAfter ? T.allBonus : 0);
  const claimAll = claimSum ? `<button class="btn gold tk-get-all" data-a="taskClaim" data-id="ready"><span>${$t('Забрать всё')}</span><span class="tk-ga-v">${RWS(claimSum)}+${claimSum}</span></button>` : '';
  return `<div class="panel tk-panel" data-tut="tasks">
      <div class="tk-head"><h3>${$t('Задания дня')}<small class="tk-new">${$t('новые через {0}', fmtLeft(nextMskMidnight() - now()))}</small></h3>${claimAll}</div>
      ${rows}
      <div class="tk-all ${T.allReady ? 'ready' : ''} ${T.allClaimed ? 'claimed' : ''} ${S.justTask === 'all' ? 'just' : ''}"${T.allReady ? ' data-a="taskClaim" data-id="all"' : ''}>
        <i class="tk-chest">${IC('pouch')}</i>
        <div class="grow"><b>${$t('Бонус за все задания')}</b>
          <div class="tk-segs">${T.list.map((t) => `<i class="${t.claimed ? 'on' : t.progress >= t.goal ? 'half' : ''}"></i>`).join('')}</div>
          <small>${T.allClaimed ? $t('Бонус получен') : T.allReady ? $t('Забери бонус') : `${$t('Выполнено {0} из {1}', madeN, T.list.length)}`}</small></div>
        <span class="tk-pill big">${T.allClaimed ? CHECK_SVG : `${RWS(T.allBonus)}+${T.allBonus}`}</span>
      </div>
    </div>`;
}
const flashJust = (key, val) => { S[key] = val; setTimeout(() => { if (S[key] === val) S[key] = null; }, 1600); };

// ---------- итог боя ----------
// «Звезда боя» — по вкладу: урон + лечение + отражённое щитом (16.11.2026, разбор итога: «показывать альтернативный
// показатель, если звезда боя определяется не только уроном — например, лечение или предотвращённый урон»)
function battleMvp() {
  const units = S.battle?.state?.sides?.A?.units || [];
  const D = S.dmgBy || {}, Hl = S.healBy || {}, Bl = S.blockBy || {};
  let best = null;
  for (const i of new Set([...Object.keys(D), ...Object.keys(Hl), ...Object.keys(Bl)])) {
    const dmg = D[i] || 0, heal = Hl[i] || 0, block = Bl[i] || 0, score = dmg + heal + block;
    if (!best || score > best.score) best = { i: Number(i), dmg, heal, block, score };
  }
  const u = best && units[best.i];
  return u ? { id: u.id, name: u.name, dmg: best.dmg, heal: best.heal, block: best.block } : null;
}
// Итог Испытания: «Ты затмила королеву» / «Королева удержала корону», награды, первая победа, энергия.
function showTrialResult(r) {
  const q = S.CARDS[r.trial.queen];
  const R = STEP_R[r.trial.step - 1];
  snd.sfx(r.win ? 'win' : 'lose');
  const tile = (ic, n, t, k) => `<div class="rs-tile" style="--k:${k}"><i>${ic}</i><b><span class="pl">+</span>${n}</b><small>${t}</small></div>`;
  const shardTile = (x) => [ICON.shardOf(`var(--r-${S.CARDS[x.id].rarity})`), x.n, esc(S.CARDS[x.id].name) + (x.unlocked ? $t(' · открыта!') : '')];
  // эссенция: в плитке — за саму победу, разовый бонус за первую победу на ступени — отдельной строкой ниже
  // (сервер шлёт в essence всё вместе, в first — бонус: «дали 80 вместо 10» — 10.11.2026)
  const tiles = r.win ? [
    [ICON.essence, r.essence - (r.first || 0), $t('эссенция')],
    r.iskry ? [RWS(r.iskry), fmt(r.iskry), pl(r.iskry, 'искра', 'искры', 'искр')] : null,
    r.shard ? shardTile(r.shard) : null,
    r.queenShard ? shardTile(r.queenShard) : null,
    [`<img src="/visuals/icons/level.webp?v=1" alt="">`, r.xp, $t('опыт')],
  ].filter(Boolean).map((x, k) => tile(...x, k)).join('') : '';
  const why = q?.boss
    ? (r.win ? `${$t('{0} повержен', q.name)}` : r.reason === 'time' ? `${$t('{0} выстоял: твои ходы кончились', q.name)}` : r.reason === 'surrender' ? $t('Бой окончен досрочно') : `${$t('{0} оказался сильнее', q.name)}`)
    : (r.win ? $t('Ты затмила королеву') : r.reason === 'time' ? $t('Королева удержала корону: твои ходы кончились') : r.reason === 'surrender' ? $t('Бой окончен досрочно') : $t('Королева удержала корону'));
  const max = S.me.trials?.max || 3;
  openSheet(`<div class="result rs ${r.win ? 'win' : 'loss'} qt-res">
    ${resultHero(r.win, why)}
    <div class="qt-res-sub">${$t('Испытание · {0} · ступень {1}', esc(q?.name || ''), R)}</div>
    ${r.win ? `<div class="rs-gain">${tiles}</div>` : `<div class="small muted">${r.lossesLeft === 0 ? $t('Энергия цела, но попытки на сегодня кончились — новые в 00:00.')
      : r.lossesLeft ? $t('Энергия цела. Проиграть сегодня можно ещё {0}: попробуй ещё раз или возьми ступень ниже.', r.lossesLeft)
        : $t('Энергия цела: попробуй ещё раз или возьми ступень ниже.')}</div>`}
    ${r.first ? `<div class="qt-firstwin"><b>${$t('Бонус за первую победу на {0}', R)}</b><span>${$t('+{0} эссенции{1}', r.first, r.opened ? ` ${$t('· открыта ступень {0}', STEP_R[r.opened - 1])}` : '')}</span></div>` : ''}
    ${r.title ? `<div class="qt-firstwin"><b>${$t('Новый титул')}</b><span>«${esc(r.title)}»</span></div>` : ''}
    <div class="qt-res-en">${$t('энергия {0} / {1}', r.energy, max)}</div>
    ${r.win && q?.boss ? `<button class="btn block share-btn" style="margin-top:10px" data-a="shareBoss" data-id="${esc(q.id)}" data-n="${r.trial.step}">${$t('{0} Победу — в сторис', ICON.spark)}</button>` : ''}
    <div class="btns" style="margin-top:12px"><button class="btn" data-a="trialsBack">${$t('К испытаниям')}</button>${r.energy > 0 && r.lossesLeft !== 0 ? `<button class="btn primary ux-slash ux-hot" data-a="trialAgain"><span>${$t('Ещё раз')}</span></button>` : `<button class="btn primary ux-slash ux-hot" data-a="battleClose"><span>${$t('На арену')}</span></button>`}</div>
  </div>`);
  if (r.win) fx.celebrate('#ff4a5c');
  tut.emit('result');
}

// Итог атаки в битве гильдий (public/guild-war.js, сервер — game/guild-war.js): сколько очков атака принесла гильдии.
// Трофеи не меняются. forced / late — битва уже закончилась, бой доиграл ИИ.
function showWarResult(r, reason) {
  const g = r.gwar;
  snd.sfx(r.win ? 'win' : 'lose');
  openSheet(`<div class="result rs ${r.win ? 'win' : 'loss'}">
    ${resultHero(r.win, reason)}
    <div class="qt-res-sub">${$t('Битва гильдий · соперник: {0}', esc(g.to || ''))}</div>
    <div class="ux-w-res"><b><span class="pl">+</span>${g.pts}</b><small>${$t('очков гильдии из {0}', g.max)}</small>
      <span>${$t('выбито {0} из 5', g.kos)}${r.win ? ` · ${$t('победа')}` : ''}</span></div>
    <div class="small muted">${g.forced || g.late ? $t('Битва уже закончилась: этот бой доиграл ИИ.') : g.left ? $t('Атак в этой битве осталось: {0}.', g.left) : $t('Атаки в этой битве кончились.')}</div>
    <div class="btns" style="margin-top:12px"><button class="btn" data-a="battleClose">${$t('Закрыть')}</button><button class="btn primary ux-slash ux-hot" data-a="gwBack"><span>${$t('К битве')}</span></button></div>
  </div>`);
  if (r.win) fx.celebrate('#c27bff');
  tut.emit('result');
}

// Шапка итога боя. С 15.11.2026 (хозяин игры: «экран победы и поражения надо полностью перерисовать в новом стиле, сделать лучше
// анимацию через килинг, убрать статичное свечение, оформить приятно») — новая проводница в рисовке островов (победа: праздничная
// сцена у моря, поражение: сумерки на краю сцены), ролик Kling 4.0 по первому кадру; лучей и свечения за надписью больше нет.
// Шапка итога: картинка и ролик-петля. Поражение — ?v=7 (16.11.2026, «а чо у нее огромная карта сгень такую же как в победе»:
// карта в руках перерисована маленькой — на коленях; «почему из нее сакура спавнится и вылетает»: лепестки в воздухе с картинки
// сняты, ролик Kling снят без них, падающую сакуру пускает код — data-petals, petalFall в fx.js)
// art — своя картинка итога вместо общей (1280×720, левая половина спокойная — под надпись), без живого ролика: победа в Бездне
function resultHero(win, reason, art = '') {
  return `<div class="result-art"${win ? '' : ' data-petals'}>
    ${art ? `<img src="${art}" alt="" width="1280" height="720">`
    : `<img src="/visuals/result-${win ? 'victory' : 'defeat'}.webp?v=${win ? 3 : 7}" alt="" width="1280" height="720" data-loop="/visuals/result-${win ? 'victory.mp4?v=3' : 'defeat.mp4?v=7'}" data-loop-class="res-video">`}
    <div class="result-art-copy"><div class="big ${win ? 'win' : 'loss'}">${win ? $t('Победа!') : $t('Поражение')}</div>
      <div class="rs-reason">${esc(reason)}</div></div>
  </div>`;
}

// пустой экран: проводница со своей картинкой, заголовок, подсказка и кнопка, что сделать дальше
const emptyGuide = (img, title, text, btn = '') => `<div class="eg2"><img src="/visuals/empty/${img}.webp" alt="" width="512" height="512" loading="lazy" decoding="async">
  <div class="eg2-txt"><b>${title}</b><p>${text}</p>${btn}</div></div>`;

// Сцена «Новый остров»: награда за прибытие и что открылось на этом острове.
function islandArrive(ni) {
  const I = S.roster.islands || [];
  const cur = I[ni.index] || {}, prev = I[ni.index - 1] || {};
  let reward = '';
  if (ni.reward) reward = rewardBadges(ni.reward).map((b) => `<div class="ia-rw"><i>${b.ic}</i><b>${b.n}</b><em>${b.t}</em></div>`).join('');
  const perks = [];
  if ((cur.bonus || 0) > (prev.bonus || 0)) perks.push(`${$t('+{0}% искр за победы', Math.round(cur.bonus * 100))}`);
  // вернулся на остров после сброса сезона (ni.again): рамка, обмен и перековка открыты ещё в первый раз — их не повторяем
  const look = ni.again ? null : LOOKS.find((l) => l.group === 'islands' && l.island === ni.index);
  if (look) perks.push(`${$t('Рамка «{0}»', esc($t(look.name)))}`);
  const tr = S.roster.trade;
  if (!ni.again && tr?.minIsland === ni.index) perks.push((S.me.level || 0) < tr.minLevel ? `${$t('Обмен с друзьями с {0} уровня', tr.minLevel)}` : $t('Обмен с друзьями'));
  if (!ni.again && S.roster.forge?.bigIsland === ni.index) perks.push($t('Перековка Legendary и Mythic'));
  return fx.islandArrive({ index: ni.index, total: I.length || 8, name: esc(ni.name), art: `/islands/${fx.islandScene(ni.index).id}.webp?v=${fx.islandV(fx.islandScene(ni.index).id)}`, reward, perks, again: !!ni.again });
}

async function showResult(r) {
  clearInterval(S.timer);
  fx.endFinale();
  $('#battle')?.classList.add(r.win ? 'won' : 'lost');
  fx.notifyHaptic(r.win ? 'success' : 'warning');
  const two = r.gmode === 'duo'; // бой 2 на 2: сдаются и проигрывают вдвоём
  const reason = { ko: r.win ? $t('Все соперницы ушли с подиума') : two ? $t('Все ваши тянки ушли с подиума') : $t('Все твои тянки ушли с подиума'), jury: $t('Решение жюри'),
    surrender: two ? (r.win ? $t('Соперники вышли из боя') : $t('Вы оба вышли из боя')) : r.win ? $t('Соперник сдался') : $t('Ты сдался'),
    afk: r.win ? $t('Соперник пропустил три хода') : $t('Пропущено три хода подряд') }[r.reason] || '';
  if (r.gwar) return showWarResult(r, reason);
  if (r.raid) return ny.raidResult(r); // рейд новогоднего ивента: очки в общую шкалу (public/newyear.js)
  if (r.ny) setTimeout(() => ny.after(r.ny), 900); // огонь гирлянды, снежинки, Путь Основательницы — плашкой поверх итога
  if (r.abyss) return abyss.result(r); // Бездна: звёзды зала, сундук этажа (public/abyss.js)
  if (r.trial) return showTrialResult(r);
  if (r.newIsland) fx.islandFlyWarm?.(r.newIsland.index); // перелёт на новую арену — грузить заранее, пока идут сундук и подсчёт
  if (r.friendly) {
    snd.sfx(r.win ? 'win' : 'lose');
    // дружеский бой гильдии (часть «б»): режим и дорога обратно в чат гильдии, где висят вызовы (опыта гильдии он не даёт)
    const note = r.gmode ? `${$t('Бой гильдии · {0} · без трофеев и наград', esc(gd.modeLabel(r.gmode, r.grule)))}`
      : r.pvp ? $t('Живой бой с другом, без трофеев и наград') : $t('Дружеский бой, без трофеев и наград');
    openSheet(`<div class="result">${resultHero(r.win, reason)}
      <div class="muted">${note}</div>
      <div class="btns" style="margin-top:14px"><button class="btn" data-a="battleClose">${$t('Закрыть')}</button>${r.gmode
        ? `<button class="btn primary ux-slash ux-hot" data-a="gdDuelAgain"><span>${$t('В чат')}</span></button>` : r.pvp
        ? `<button class="btn primary ux-slash ux-hot" data-a="duelLiveAgain"><span>${$t('Вызвать ещё')}</span></button>` : `<button class="btn primary ux-slash ux-hot" data-a="duelAgain"><span>${$t('Ещё раз')}</span></button>`}</div></div>`);
    return;
  }
  if (r.chest) {
    // wallet.to — баланс уже с наградой: ответ на последний ход принёс me (api → S.me), сцена докручивает счётчик до него
    await fx.podiumChest({ iskry: r.chest.iskry, iskryIcon: ICON.sparkN(r.chest.iskry), sparkIcon: ICON.spark, wallet: { to: S.me?.iskry },
      loot: r.chest.shards.map((x) => ({ html: cardHtml(x.id, { noVerse: true, preview: true, noSkin: true }), rarity: S.CARDS[x.id]?.rarity, verse: S.CARDS[x.id]?.verse, text: x.unlocked ? $t('открыта!') : x.isNew ? $t('новая') : `+${x.shards || 1}` })) });
  }
  if (r.newIsland) await islandArrive(r.newIsland);
  const m = S.me;
  const before = r.trophies - r.trophiesDelta;
  const isl = m.island || {};
  const lo = isl.from || 0, hi = isl.next?.from;
  const frac = (t) => (hi ? Math.max(0, Math.min(1, (t - lo) / (hi - lo))) : 1);
  const p0 = r.newIsland ? 0 : frac(before), p1 = frac(r.trophies);
  const mvp = battleMvp();
  const every = m.daily.chestEvery || 5;
  const prog = r.chest ? every : m.daily.chestProgress;
  const pips = Array.from({ length: every }, (_, i) => `<i class="${i < prog ? 'on' : ''} ${r.win && r.iskry && i === prog - 1 ? 'new' : ''}" style="--k:${i}"></i>`).join('');
  // «+8» целиком и подпись — по центру под значком (плюс поменьше, в строке с числом — theme.css, .rs-tile b .pl)
  const tile = (ic, n, t, k) => `<div class="rs-tile" style="--k:${k}"><i>${ic}</i><b><span class="pl">+</span>${n}</b><small>${t}</small></div>`;
  const XP_IC = '<img src="/visuals/icons/level.webp?v=1" alt="">';
  const PASS_IC = '<img src="/visuals/icons/crown-premium.webp?v=1" alt="">'; // пропуск сезона — корона премиума
  const tiles = [r.iskry ? [RWS(r.iskry), fmt(r.iskry), pl(r.iskry, 'искра', 'искры', 'искр')] : null, [XP_IC, r.xp, $t('опыт')], r.pass ? [PASS_IC, r.pass, $t('пропуск')] : null]
    .filter(Boolean).map((x, k) => tile(...x, k)).join('');
  // «Звезда боя»: главное — то, чего у неё больше (урон, лечение, отражённое щитом), и второе, если есть
  const mvpLine = mvp ? [[mvp.dmg, $t('{0} урона', fmt(mvp.dmg))], [mvp.heal, $t('{0} лечения', fmt(mvp.heal))], [mvp.block, $t('{0} отражено', fmt(mvp.block))]]
    .filter(([v], k) => v > 0 || k === 0).sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, t]) => t).join(' · ') : '';
  const ARROW = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9l6-6M4.2 3H9v4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  snd.sfx(r.win ? 'win' : 'lose');
  openSheet(`<div class="result rs ${r.win ? 'win' : 'loss'}">
    ${resultHero(r.win, reason)}
    <div class="rs-rate">
      <small class="rs-rate-l">${$t('Рейтинг арены')}</small>
      <div class="rs-tro">
        <span class="rs-cup">${IC('trophy')}</span>
        <b class="rs-num">${fmt(before)}</b>
        <span class="rs-delta ${r.trophiesDelta > 0 ? 'up' : r.trophiesDelta < 0 ? 'down' : ''}">${r.trophiesDelta > 0 ? '+' : r.trophiesDelta < 0 ? '−' : ''}${Math.abs(r.trophiesDelta)}${r.trophiesDelta ? ARROW : ''}</span>
      </div>
      <div class="rs-isl">
        <div class="row between small"><span>${esc(isl.name || '')}</span><span class="muted">${hi ? `${$t('до «{0}»: {1}', esc(isl.next.name), fmt(Math.max(0, hi - r.trophies)))}` : $t('вершина островов')}</span></div>
        <div class="rs-bar"><i style="--p0:${p0.toFixed(3)};--p1:${p1.toFixed(3)}"></i></div>
      </div>
    </div>
    ${road.resultRow(r)}
    ${r.newIsland ? `<div class="rs-new"><div class="rs-new-art" style="background-image:url('/islands/sm/${fx.islandScene(r.newIsland.index).id}.webp?v=${fx.islandV(fx.islandScene(r.newIsland.index).id)}')"></div>
      <div class="grow"><small>${r.newIsland.again ? $t('Снова на острове') : $t('Новый остров')}</small><b>${esc(r.newIsland.name)}</b>${r.newIsland.reward ? `<span class="small">${esc(rewardSummary(r.newIsland.reward) || '')}</span>` : ''}</div></div>` : ''}
    ${r.noReward ? `<div class="small muted rs-none">${$t('Сданный бой — без наград')}</div>` : `<div class="rs-gain">${tiles}</div>`}
    ${r.win && r.rewardedLeft <= 0 && !r.iskry ? $t('<div class="small muted">Наградные победы на сегодня кончились — дальше бои только на трофеи.</div>') : ''}
    ${r.win && (r.iskry || r.chest) ? `<div class="rs-chest${r.chest ? ' got' : ''}"><i class="rs-chest-ic">${IC('chest-podium')}</i><span>${$t('Сундук подиума')}</span>${r.chest
      ? `<em class="rs-got">${CHECK_SVG}${$t('Награда получена')}</em>`
      : `<div class="rs-pips">${pips}</div><small>${prog}/${every}</small>`}</div>` : ''}
    ${mvp ? `<div class="rs-mvp"><div class="rs-mvp-card"><i class="rs-mvp-glow" aria-hidden="true"></i>${cardHtml(mvp.id, { noVerse: true, preview: true })}<i class="rs-mvp-sp" aria-hidden="true"></i><i class="rs-mvp-sp" aria-hidden="true"></i><i class="rs-mvp-sp" aria-hidden="true"></i></div>
      <div class="grow"><small>${r.win ? $t('Звезда боя') : $t('Лучшая в команде')}</small><div class="rs-mvp-nm"><b>${esc(mvp.name)}</b><i class="rs-mvp-badge">MVP</i></div><span>${mvpLine}</span></div></div>` : ''}
    <div class="btns" style="margin-top:12px"><button class="btn" data-a="battleClose">${$t('На арену')}</button><button class="btn primary ux-slash ux-hot" data-a="battleAgain"><span>${$t('Ещё бой')}</span></button></div>
  </div>`);
  fx.rollNumber($('.rs-num'), r.trophies, { from: before, delay: 650 }); // вместе со шкалой (rsBar с .65 с)
  if (r.win) fx.celebrate(r.newIsland ? '#ee5dff' : '#f5c04a');
  tut.emit('result');
}

// ============================ клики ============================
const H = {
  chanOpen() {
    const url = S.me?.channel?.url;
    if (!url) return;
    if (IN_TG && tg.openTelegramLink) tg.openTelegramLink(url); else window.open(url, '_blank', 'noopener');
  },
  chanCheck() { chanAsk(false); },
  tab: (d, el) => {
    const menu = !d.col && !!el?.matches?.('.nav button[data-t]'), prev = S.tab;
    // нажали на вкладку, которая уже едет на своё место (повторное нажатие от нетерпения), — пусть доедет: сборка экрана
    // посреди доезда остановила бы страницу и собрала её заново
    if (menu && prev === d.t && PV.snap) return;
    // по кнопкам меню нажимают подряд, пока страницы ещё едут, — страницы подхватываются там, где едут, и едут к новой
    // вкладке, как при листании подряд: без остановки и без работы «страница доехала» посередине (pvGo)
    if (menu && prev !== d.t && PV.snap && pvGo(d.t, false)) return;
    pvFinish(); // страницы ещё доезжали после листания — сразу на место
    const order = [...document.querySelectorAll('.nav button[data-t]')].map((b) => b.dataset.t);
    closeSheet(); abyss.forgetBack(); if (d.col) { S.colTab = d.col; if (d.col === 'team' && hasSlots()) S.teamSlot = mainSlot(); }
    // страница вкладки собрана заранее — едет, как при листании, без сборки экрана (pvGo). Без сверки разметки — только
    // нажатие на саму кнопку меню: кнопка на странице или в окне и вызов из кода могли сменить раздел или отбор
    if (prev !== d.t && pvGo(d.t, !menu)) return;
    S.tab = d.t; if (d.t === 'shop') S.shop = null; if (d.t === 'profile') { S.ref = null; S.friends = null; } if (d.t === 'guild') gd.again(); render(); haptic('soft'); snd.sfx('tab'); tut.emit('tab:' + d.t);
    if (prev !== d.t) fx.tabCut(Math.sign(order.indexOf(d.t) - order.indexOf(prev)) || 1); // «нарезка кадра» в сторону новой вкладки
  },
  colTab: (d) => { const changed = S.colTab !== d.t; S.colTab = d.t; if (d.t !== 'team') abyss.forgetBack(); if (d.t === 'forge') S.forge = null; render(changed); tut.emit('colTab:' + d.t); },
  // из карточки особой карты — в Кузню, сразу на её редкость (srcHint)
  forgeFor: (d) => { S.forgeRarity = S.CARDS[d.id]?.rarity || 'mythic'; S.forge = null; H.tab({ t: 'collection', col: 'forge' }); },
  fVerse: (d) => { S.fVerse = d.v; render(); },
  // плитка верса в стандартном паке → коллекция, отобранная по этому версу
  gVerseCol: (d) => { S.fVerse = d.v; S.fRarity = 'all'; H.tab({ t: 'collection', col: 'cards' }); },
  cvToggle: (d) => { const s = cvClosed(); s.has(d.v) ? s.delete(d.v) : s.add(d.v); try { localStorage.setItem(`uwuCv:${S.me.id}`, JSON.stringify([...s])); } catch {} render(); },
  cCompact: () => { S.cCompact = !S.cCompact; try { localStorage.setItem('uwuCompact', S.cCompact ? '1' : ''); } catch {} render(); },
  cOwned: () => { S.cOwned = !S.cOwned; try { localStorage.setItem('uwuOwned', S.cOwned ? '1' : ''); } catch {} render(); cfRefresh(); haptic('soft'); },
  // коллекция (разбор 16.11.2026): лист «Фильтр», сброс, только избранные, очистка поиска, галерея артов
  cfOpen: () => openSheet(cfSheetHtml()),
  cfReset: () => { S.fRarity = 'all'; S.fStyle = 'all'; S.fRole = 'all'; S.cSort = 'power'; S.cOwned = false; S.cFav = false; S.cUp = false; try { localStorage.setItem('uwuOwned', ''); } catch {} render(); cfRefresh(); haptic('soft'); },
  cFav: () => { S.cFav = !S.cFav; render(); cfRefresh(); haptic('soft'); },
  // фильтр коллекции (разбор «Карт» 16.11.2026, пункт 10): стиль, роль, «Можно поднять»
  fStyle: (d) => { S.fStyle = S.fStyle === d.v ? 'all' : d.v; render(); cfRefresh(); },
  fRole: (d) => { S.fRole = S.fRole === d.v ? 'all' : d.v; render(); cfRefresh(); },
  cUp: () => { S.cUp = !S.cUp; render(); cfRefresh(); haptic('soft'); },
  cqClear: () => { const inp = $('#content input[data-cq]'); if (inp) inp.value = ''; cardSearch(''); },
  // сердечко в карточке: сразу на экране, потом на сервере (card/fav); отказ — вернуть как было
  cardFav: async (d, el) => {
    const was = favSet(), on = !was.has(d.id);
    const set = (v) => { el.classList.toggle('on', v); el.setAttribute('aria-pressed', String(v)); };
    S.me.favs = on ? [...was, d.id] : [...was].filter((x) => x !== d.id);
    set(on);
    haptic(on ? 'medium' : 'soft');
    if (S.tab === 'collection') render();
    try { await api('card/fav', { id: d.id, on }); } catch { S.me.favs = [...was]; set(!on); if (S.tab === 'collection') render(); }
  },
  // «Арт» в карточке открытой карты — галерея с неё; листается по открытым картам коллекции в том порядке, что на экране
  galleryCard: (d) => {
    const ids = S.tab === 'collection' && S.colTab === 'cards' ? [...document.querySelectorAll('#content .album-grid > [data-id]:not([hidden])')].map((x) => x.dataset.id).filter((id) => S.me.cards[id]?.unlocked) : [];
    openGallery(ids.includes(d.id) ? ids : [d.id], Math.max(0, ids.indexOf(d.id)));
  },
  // «где взять» в карточке закрытой карты (whereHtml): баннер её верса, стандартный пак, лавка с Mythic дня
  whereBanner: (d) => { S.gBanner = d.v; S.gTab = 'verse'; H.tab({ t: 'gacha' }); },
  whereStd: () => { S.gTab = 'std'; H.tab({ t: 'gacha' }); },
  whereShop: () => H.tab({ t: 'shop' }),
  cfGallery: () => {
    const ids = [...document.querySelectorAll('#content .album-grid > [data-id]:not([hidden])')].map((el) => el.dataset.id).filter((id) => S.me.cards[id]?.unlocked);
    if (ids.length) openGallery(ids, 0); else rewardToast($t('Здесь пока нет открытых карт'), '', 'toast-nocards');
  },
  // «Собрать сильнейшую» — сначала превью (teamBestSheet), собирает «Собрать»: карты переезжают, над силой «+N» (разбор «Команды»)
  teamBest: (d) => teamBestSheet(d.k),
  teamBestGo: async (d) => {
    const theme = d.k === 'theme';
    const bt = theme ? themeBuild() : bestTeam(), t = curTeam();
    if (!bt || !t) return;
    const before = teamSnap(), was = teamCalc(t.ids).power;
    await saveTeam(bt.ids, bt.captain);
    closeSheet(); render();
    teamFlip(before, teamCalc(bt.ids).power - was);
    rewardToast(theme ? $t('Собрана команда под тему дня') : $t('Собрана сильнейшая команда'), '', 'toast-team');
  },
  // повторное нажатие на открытый слот — «Сила команды» (сила стоит только во вкладке слота)
  // вкладка слота: выбранный собранный слот сразу основная (toMain); открытый основной — окно «Сила команды»; открытый не
  // основной (пришли из Испытаний) — нажатие делает его основной
  teamSlotSel: (d) => {
    const i = Number(d.i);
    if (i === openSlot() && curTeam()) {
      if (i === mainSlot() || curTeam().ok === false) { teamPowerSheet(); return; }
      toMain(i); haptic('soft'); render(); return;
    }
    S.teamSlot = i; toMain(i); haptic('soft'); render();
  },
  tmPower: () => teamPowerSheet(),
  tmHintX: (d, el) => { tmHintOff(); el?.closest('.tm-tip')?.remove(); },
  // «Подробнее» в строке бонусов (п. 3): панель «Бонусы команды» раскрывается на месте, без перерисовки
  tmBonus: (d, el) => {
    S.tmBonus = !S.tmBonus;
    const p = $('#content .tm-bonus');
    if (p) p.hidden = !S.tmBonus;
    el?.setAttribute('aria-expanded', S.tmBonus ? 'true' : 'false');
    if (S.tmBonus && p) p.scrollIntoView({ behavior: fx.reduced ? 'auto' : 'smooth', block: 'nearest' });
  },
  // «Нет Музы» и подсказка союза (п. 7): замена сразу с фильтром — на место самой слабой, без которой роль или союз не
  // пропадут (капитан остаётся)
  tmFix: (d) => {
    const t = tmTeam();
    if (!t || t === S.tmDraft) return;
    const pw = (id) => S.me.cards[id]?.stats?.beauty || 0;
    const roleN = (r) => t.ids.filter((id) => S.CARDS[id]?.role === r).length;
    const ok = (id) => id !== t.captain && (d.fk === 'v' ? S.CARDS[id]?.verse !== d.fv : roleN(S.CARDS[id]?.role) > 1);
    const all = [0, 1, 2, 3, 4].filter((i) => t.ids[i] !== t.captain);
    const pool = all.filter((i) => ok(t.ids[i]));
    const slot = (pool.length ? pool : all).sort((a, b) => pw(t.ids[a]) - pw(t.ids[b]))[0];
    openSlotPicker(slot, { [d.fk === 'v' ? 'v' : 'role']: d.fv });
  },
  // быстрые фильтры выбора тянки (п. 8)
  pickQuick: (d) => {
    // data-qk / data-qv, а не data-k / data-v: элементы с data-k и data-v fx.countUps считает числами и крутит (было «не число»)
    if (d.qk === 'up') S.pickUp = !S.pickUp;
    else { const f = S.pickF || PICK_F0; S.pickF = { ...f, [d.qk]: f[d.qk] === d.qv ? 'all' : d.qv }; }
    pickRefresh();
  },
  // черновик пустого слота: дособрать сильнейшими, начать заново, убрать тянку с места
  draftFill: async () => {
    const d = S.tmDraft;
    if (!d || d.slot !== openSlot()) return;
    const own = Object.entries(S.me.cards).filter(([id, e]) => e.unlocked && S.CARDS[id] && !d.ids.includes(id))
      .map(([id, e]) => ({ id, b: e.stats?.beauty || 0 })).sort((a, b) => b.b - a.b);
    if (own.length < d.ids.filter((x) => !x).length) { toast($t('Не хватает открытых тянок')); return; }
    let k = 0;
    d.ids = d.ids.map((id) => id || own[k++].id);
    await draftSave();
  },
  draftReset: () => { S.tmDraft = null; render(); },
  draftRemove: (d) => { const t = S.tmDraft; if (!t) return; t.ids[Number(d.i)] = null; t.captain = draftCaptain(t); closeSheet(); render(); },
  // «Фильтр» в выборе тянки: ряды редкости, стиля, роли и верса раскрываются под строкой поиска
  pickFOpen: (d, el) => { S.pickOpen = !S.pickOpen; $('#overlay .pick-filters')?.toggleAttribute('hidden', !S.pickOpen); el?.setAttribute('aria-expanded', String(!!S.pickOpen)); haptic('soft'); },
  teamBuild: async (d) => {
    const min = styleMin(d.k), bt = buildFor(d.k, min);
    const label = TEAM_BUILDS.find(([k]) => k === d.k)?.[1] || '';
    if (!bt) { toast(min < 5 ? $t('Для «{0}» не хватает открытых тянок этого стиля', label) : `${$t('Для «{0}» не хватает открытых тянок: нужно пять подходящих', label)}`); return; }
    const before = teamSnap();
    await saveTeam(bt.ids, bt.captain);
    rewardToast(d.k === 'copy' ? $t('Основная скопирована в слот') : min < 5 ? $t('Команда под печать собрана') : `${$t('Собрана команда «{0}»', label)}`, '', 'toast-team');
    render();
    teamFlip(before); // в пустой слот тянки встают по одной
  },
  // «Очистить слот»: основную не очистить — она сначала переходит на первый другой собранный слот, он и откроется
  teamClear: async () => {
    const i = openSlot(), to = S.me.slots.findIndex((x, k) => k !== i && x && x.ok !== false);
    if (to < 0) return;
    await mainQ;
    if (i === mainSlot()) await api('team/main', { slot: to });
    await api('team/slot', { slot: i, ids: [] });
    S.teamSlot = mainSlot();
    rewardToast($t('Слот очищен'), '', 'toast-slot');
    render();
  },
  fRarity: (d) => { S.fRarity = S.fRarity === d.v ? 'all' : d.v; render(); cfRefresh(); }, // повторное нажатие — снова все
  // фильтр в выборе тянки для команды: перерисовать кнопки и сетку на месте
  pickF: (d) => {
    S.pickF = d.k === 'reset' ? { ...PICK_F0 } : { ...(S.pickF || PICK_F0), [d.k]: d.v };
    if (d.k === 'reset') S.pickUp = false;
    pickRefresh();
  },
  cSort: (d) => { S.cSort = d.s; render(); cfRefresh(); },
  // карта из сетки коллекции (разбор «Карт» 16.11.2026, пункт 3): окно не въезжает снизу, а проявляется, и карта летит из
  // своей клетки на место большой карты (cardFly, как из итога круток); клетка пустеет, пока карточка открыта, а при
  // закрытии карта возвращается в неё (dismissSheet). Из других мест и при «меньше движения» — как раньше
  card: (d, el) => {
    if (S.me.cards[d.id]?.unlocked) markSeen(d.id);
    itm.reset();
    const tile = el?.closest?.('.album-grid') && !$('#overlay').innerHTML && !fx.reduced ? el.querySelector('.card') : null;
    const from = tile?.getBoundingClientRect();
    openCard(d.id);
    const big = $('#overlay .card-sheet .detail .card');
    if (!big || !from?.width) return;
    const wrap = $('#overlay .sheet-wrap'), sheet = $('#overlay .sheet');
    sheet.style.animation = 'none';
    wrap.style.animation = 'none';
    wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
    cardFly({ ...flySrc(big), from }, big, 480);
    tile.style.visibility = 'hidden';
    S.cardHome = { id: d.id, el: tile };
  },
  // карта в итоге круток: её карточка поверх, итог запоминается и вернётся при закрытии карточки (closeSheet)
  // карта летит из своей клетки на место большой карты карточки (sheetSwap + cardFly)
  pullCard: (d, el) => {
    const sh = $('#overlay .sheet');
    if (!sh || !S.CARDS[d.id] || S.openingPack) return;
    const from = el?.querySelector('.front .card')?.getBoundingClientRect();
    S.pullBack = { html: sh.innerHTML, top: sh.scrollTop, i: d.i };
    sheetSwap(() => H.card(d), `.flip[data-i="${d.i}"] .front .card`);
    const big = $('#overlay .card-sheet .detail .card');
    if (big && from) cardFly({ ...flySrc(big), from }, big);
  },
  closeSheet: () => dismissSheet(),
  worldChat: () => worldChat.open(),
  sheetBg: (d, el, ev) => { if (ev.target === el) dismissSheet(); },

  // «На сцену!» и «Продолжить бой»: кнопка остаётся нажатой, от неё расходится вспышка и экран темнеет, пока сервер собирает бой;
  // открытый бой (с заставкой поверх) проступает из затемнения (fx.stageGo, 16.11.2026)
  // Перед боем страница арены заново не собирается (20.11.2026, docs/perf-2026-11-20.md, «Седьмая часть»): бой открывается
  // в той же задаче, и арену сразу прячет body.in-battle (display: none) до конца боя, а closeBattle собирает её заново
  // уже с итогом. Раньше здесь стоял render() — около 120 мс скрипта и стилей при ×4 CPU в самой долгой задаче открытия
  // боя. Из сборки остаётся то, что от разметки не зависит, — как у тихой перерисовки: подсветка обучения и экран
  // подписки на канал (chanGate решает сам: в бою он ждёт)
  battleStart: async (d, el) => {
    const go = fx.stageGo?.(el);
    try { const b = await api('battle/start'); await go?.covered; tut.refresh(); chanGate(); openBattle(b, !b.timeout && !b.result); resumedEnd(b); } finally { go?.out(); }
  },
  trialsOpen: () => openTrials(),
  trialGo: (d) => startTrial(Number(d.n)),
  // выбор ступени в листе Испытаний (третий разбор, п. 1): строка — как переключатель, «В бой» — в полосе внизу
  trialSel: (d) => { const n = Number(d.n); if (S.trialStep === n) return; S.trialStep = n; haptic('soft'); renderTrials(); },
  // будущий босс в ряду (п. 8): нажатие — каким он будет, повторное или «сегодня» — закрыть
  trialPeek: (d) => { const k = Number(d.k); S.trialPeek = k === 0 || S.trialPeek === k ? null : k; haptic('soft'); renderTrials(); },
  trialSlot: (d) => { S.trialSlot = Number(d.i); haptic('soft'); renderTrials(); },
  // собрать команду под правило дня в свободный слот (основная не меняется) и сразу выбрать её
  trialBuild: async (d) => {
    const bt = buildFor(d.k);
    if (!bt) return;
    await api('team/slot', { slot: Number(d.i), ids: bt.ids, captain: bt.captain });
    S.trialSlot = Number(d.i);
    rewardToast($t('Команда под правило собрана'), '', 'toast-team');
    renderTrials();
  },
  // к экрану команд — на выбранный слот
  trialTeams: (d) => {
    closeSheet();
    S.teamSlot = d.i === '' ? mainSlot() : Number(d.i);
    S.tab = 'collection'; S.colTab = 'team';
    render();
  },
  trialsBack: () => { closeSheet(); closeBattle(); setTimeout(openTrials, 350); },
  trialAgain: async () => {
    closeSheet(); tut.emit('resultClosed');
    const b = await api('trials/start', S.lastTrial || { step: 1 });
    openBattle(b, true);
  },
  battleResume: async (d, el) => {
    const go = fx.stageGo?.(el);
    try {
      const b = await api('battle/current'); await go?.covered;
      if (b) { openBattle(b); resumedEnd(b); } else { await api('me'); render(); }
    } finally { go?.out(); }
  },
  battleAgain: async () => { closeSheet(); tut.emit('resultClosed'); const b = await api('battle/start'); openBattle(b, true); },
  battleClose: () => { closeSheet(); closeBattle(); tut.emit('resultClosed'); road.badgeShow(); setTimeout(showLevelUp, 400); },
  // живой бой с другом
  duelLive: (d) => { closeSheet(); return duelInvite(d.id); },
  duelLiveAgain: () => { closeSheet(); closeBattle(); return duelInvite(S.lastDuel); },
  // после дружеского боя гильдии — в чат гильдии: там карточка этого боя и новые вызовы (public/guild-board.js)
  gdDuelAgain: () => { closeSheet(); closeBattle(); H.gdChatOpen(); },
  duelCancel: async () => { stopDuelWait(); closeSheet(); await api('duel/cancel', {}, { silent: true }).catch(() => {}); },
  duelAccept: async () => {
    const inv = S.duelIn;
    S.duelIn = null; clearInterval(S.duelInT); closeSheet();
    if (!inv) return;
    S.lastDuel = inv.from;
    const b = await api('duel/accept', { from: inv.from });
    openBattle(b, true);
  },
  duelDecline: async () => {
    const inv = S.duelIn;
    S.duelIn = null; clearInterval(S.duelInT); closeSheet();
    if (inv) await api('duel/decline', { from: inv.from }, { silent: true }).catch(() => {});
  },
  battleAuto: () => {
    if (!S.battle || S.battle.result || tut.isBlocking()) return;
    // без автобоя — автоход: один ход за игрока, без навыков (сервер проверяет то же)
    if (!S.me?.autoBattle) {
      const st = S.battle.state;
      if (S.animating || st.status !== 'active' || st.active !== 'A' || duoDone(st)) return;
      S.sel = null; S.mode = null;
      return act({ type: 'auto', plain: true });
    }
    S.autoBattle = !S.autoBattle;
    S.sel = null; S.mode = null;
    if (S.autoBattle || !S.animating) renderBattle();
    else {
      const button = $('[data-a="battleAuto"]');
      button.textContent = $t('Автобой');
      button.setAttribute('aria-pressed', 'false');
      button.disabled = true;
      $('.auto-caption')?.remove();
    }
  },
  endTurn: () => act({ type: 'end' }),
  emoToggle: () => emoToggle(),
  emoSend: (d) => emoSend(d.e),
  emoMute: (d, el) => { const on = !emoMuted(); try { localStorage.setItem(EMO_MUTE_KEY, on ? '1' : '0'); } catch {} el.setAttribute('aria-pressed', String(on)); if (on) emoLayer()?.querySelector('.emo-pop.opp')?.remove(); },
  // Меню боя (16.11.2026, «давай лучше оформим эти панели с кнопками»): три строки со значком и пояснением, главная —
  // «Вернуться в бой» (розовая, первой), «Выйти на арену» — бой сохранится, «Сдаться» — с какого хода можно и что будет;
  // сдача — вторым нажатием (surrender), это поражение
  battleMenu: () => {
    if (S.battle?.watch) return H.watchOut();
    const st = S.battle.state, from = S.roster.battle.surrenderFromTurn;
    // сдаться можно и в ход соперника (applyAction в battle.js); в бою 2 на 2 — только в свой ход: сдавшийся выходит,
    // за него доигрывает ИИ, вышли оба — поражение
    const canSur = st.turn >= from && st.status === 'active' && (!isDuo(st) || st.active === 'A') && !(isDuo(st) && st.duo.out.A[duoSeat()]);
    const row = (a, cls, ic, t, sub, dis = false) => `<button class="bm-row ${cls}" data-a="${a}" ${dis ? 'disabled' : ''}><i class="bm-ic" aria-hidden="true">${ic}</i><span><b>${t}</b><small>${sub}</small></span></button>`;
    openSheet(`<div class="bm"><h2>${$t('Бой')}</h2>
      ${row('closeSheet', 'go', ICON_PLAY, $t('Вернуться в бой'), $t('Ход {0} / {1}', Math.min(st.turn, S.roster.battle.maxTurns), S.roster.battle.maxTurns))}
      ${row('battleHide', '', ICON_EXIT, $t('Выйти на арену'), $t('Бой сохранится — вернёшься с арены'))}
      ${row('surrender', 'danger', ICON_FLAG, $t('Сдаться'), canSur ? (isDuo(st) ? $t('В бою 2 на 2 за сдавшегося ходит ИИ; сдались оба — поражение.') : $t('Засчитается поражение, без наград')) : st.turn < from ? $t('Можно с {0}-го хода', from) : isDuo(st) && st.duo.out.A[duoSeat()] ? $t('Ты уже вышел из боя') : isDuo(st) && st.active !== 'A' ? $t('Можно в свой ход') : $t('Бой уже закончен'), !canSur)}</div>`);
  },
  battleHide: () => { closeSheet(); closeBattle(); setTimeout(showLevelUp, 400); },
  // зритель выходит из просмотра — обратно в чат гильдии
  watchOut: () => { closeSheet(); clearInterval(S.pvpT); closeBattle(); },
  // первое нажатие — «точно?» (строка краснеет, подпись меняется на 3 с), второе — сдаться
  surrender: (d, el) => {
    if (el && !el.classList.contains('arm')) {
      el.classList.add('arm');
      const sm = el.querySelector('small'), was = sm?.textContent;
      if (sm) sm.textContent = $t('Нажми ещё раз — бой закончится поражением');
      setTimeout(() => { if (!el.isConnected) return; el.classList.remove('arm'); if (sm) sm.textContent = was; }, 3000);
      return;
    }
    closeSheet();
    // идёт показ хода (в бою 2 на 2 — и ход напарника) — act занят и нажатие бы пропало: показ доигрывается быстро, сдача уходит сразу после него
    if (S.animating) { S.giveUp = true; S.fast = true; return; }
    act({ type: 'surrender' });
  },
  mode: (d) => {
    const st = S.battle.state;
    const me = st.sides.A.units[S.sel];
    if (!me || S.animating) return;
    // ячейка способности: с целью — выбрать и нажать цель; без цели — первое нажатие выбирает (видно, что она делает),
    // второе применяет
    const k = abMode(d.m);
    if (k >= 0) {
      const s = abState(st, me, k);
      if (!s?.ok) return;
      if (!s.tg && S.mode === d.m) return act({ type: 'ability', u: me.i, k });
      S.mode = S.mode === d.m ? null : d.m;
      haptic('soft');
      return renderBattle();
    }
    // Навык роли без выбора цели (Икона; Муза, когда на подиуме она одна). В бою с ячейками способностей он работает
    // как способность без цели: первое нажатие выбирает — в подписи видно, что он делает, — второе применяет.
    // Без подписи (старый сервер) — сразу, как раньше.
    const auto = d.m === 'skill' ? skillAuto(st, me) : null;
    if (auto) {
      if (S.mode === 'skill' || !abOn(st) || !skillOf(me).hint) return act({ type: 'skill', u: me.i, ...auto });
      S.mode = 'skill';
      haptic('soft');
      return renderBattle();
    }
    S.mode = S.mode === d.m ? null : d.m;
    renderBattle();
  },
  unit: (d) => onUnitTap(d.s, Number(d.u)),
  // ячейка под замком: сказать, что её откроет
  abLock: (d) => {
    const st = S.battle?.state, me = st?.sides.A.units[S.sel], k = Number(d.k) === 1 ? 1 : 0, lv = AB()?.levels[k];
    if (!me || !lv) return;
    toast(me.level < lv ? $t('Способность откроется на {0} уровне карты', lv)
      : S.battle.pvp && !S.battle.gmode ? $t('В бою с другом ячейки работают по меньшему из двух островов')
        : $t('Эта ячейка работает {0}: бой идёт по острову нападающего', AB().from?.[k] || ''));
  },
  reserve: (d, el) => {
    if (S.animating) { S.fast = true; return; }
    // цель способности в запасе: соперница («Снайпер») или своя упавшая («Воскрешение»)
    if (S.sel !== null && abMode(S.mode) >= 0) {
      const st = S.battle.state, me = st.sides.A.units[S.sel], k = abMode(S.mode), s = abState(st, me, k), t = st.sides[d.s]?.units[Number(d.u)];
      if (s?.ok && s.tg && s.tg.side === d.s && t && s.tg.list.includes(t)) act({ type: 'ability', u: me.i, k, target: Number(d.u) });
      return;
    }
    if (d.s === 'A' && S.mode === 'swap' && S.sel !== null) {
      const st = S.battle.state, r = st.sides.A.units[Number(d.u)];
      if (r && !myUnit(st, r)) { toast($t('Это запас напарника')); return; }
      act({ type: 'swap', u: S.sel, reserve: Number(d.u) });
      return;
    }
    reservePeek(el, d.s, Number(d.u)); // второй разбор боя, п. 11: запасная — крупно, с Харизмой
  },

  // спрашиваем, чем платить: крутками (недостающие — по цене крутки, GACHA.cost1) или искрами.
  // Круток нет или идёт обучение — сразу как раньше.
  pull: (d) => {
    const count = Number(d.n), kind = d.kind;
    const have = S.me.tickets[kind] || 0;
    // искр не хватает — сразу окно с подходящим паком за Stars, а не ошибка от сервера
    const g = S.roster.gacha;
    const need = count === 1 ? (have >= 1 ? 0 : g.cost1) : (have >= 10 ? 0 : have > 0 ? (10 - have) * (g.topUp10 ?? g.cost1) : g.cost10);
    if (!tut.isActive() && need > S.me.iskry) return openTopUp(need - S.me.iskry);
    if (!have || tut.isActive()) return pullPack('pull', kind, pullParams(kind, count));
    openPayChoice(kind, count);
  },
  pullAgain: (d) => { closeSheet(); setTimeout(() => H.pull(d), 320); },
  pullPay: (d) => { closeSheet(); pullPack('pull', d.kind, pullParams(d.kind, Number(d.n), d.pay)); },
  freePull: () => pullPack('free-pull', 'std'),

  lvl: (d, button) => upgradeCard(d.id, 'level', button, Number(d.n)),
  star: (d, button) => upgradeCard(d.id, 'star', button),
  transform: (d, button) => upgradeCard(d.id, 'transform', button),
  sellOpen: (d) => openSell(d.id),
  // с единицы «+10» даёт 10, а не 11: дальше ровные десятки
  sellStep: (d) => {
    const k = Number(d.d);
    S.sellN = Math.max(1, Math.min(S.sellMax, S.sellN === 1 && k > 1 ? k : S.sellN + k));
    sellSync();
  },
  sellSet: (d) => { S.sellN = Math.max(1, Math.min(S.sellMax, Number(d.n))); sellSync(); },
  distillCard: async (d, el) => {
    const r = await api('essence/distill', { id: d.id, n: Number(d.n) });
    fx.claimBurst(el.getBoundingClientRect(), '#ff4a5c');
    rewardToast(`${$t('+{0} эссенции', r.essence)}`, '', 'essence');
    openCard(d.id); render();
  },
  sellDo: async (d, el) => { const at = el.getBoundingClientRect(); const r = await api('card/sell', { id: d.id, n: S.sellN }); rewardToast(`${$t('+{0} {1} за осколки', fmt(r.iskry), pl(r.iskry, 'искра', 'искры', 'искр'))}`, '', fx.sparkKey(r.iskry)); openCard(d.id); render(); claimFx(at, { iskry: r.iskry }); },
  toTeam: (d) => openTeamPickFor(d.id),
  makeCaptain: async (d) => { await saveTeam(curTeam().ids, d.id); rewardToast($t('Новый капитан'), '', 'crown-tiara'); openCard(d.id); render(); },
  teamSlot: (d) => openSlotPicker(Number(d.i)),
  captainSlot: async (d) => {
    const t = tmTeam();
    if (t === S.tmDraft) { t.captain = t.ids[Number(d.i)]; t.capSet = true; closeSheet(); render(); return; }
    await saveTeam(t.ids, t.ids[Number(d.i)]); closeSheet(); render(); rewardToast($t('Новый капитан'), '', 'crown-tiara');
  },
  putSlot: async (d) => {
    if (tmTeam() === S.tmDraft) { // черновик пустого слота: тянка встаёт на место, с пятой слот сохраняется
      const t = S.tmDraft, before = teamSnap();
      t.ids[Number(d.i)] = d.id; t.captain = draftCaptain(t);
      closeSheet();
      if (t.ids.every(Boolean)) { await draftSave(); return; }
      render(); teamFlip(before);
      return;
    }
    const t = curTeam();
    const ids = [...t.ids];
    const i = Number(d.i);
    const was = ids[i];
    ids[i] = d.id;
    const captain = t.captain === was ? d.id : t.captain;
    const before = teamSnap(), pw = teamCalc(t.ids).power;
    await saveTeam(ids, captain);
    closeSheet(); render();
    teamFlip(before, S.tab === 'collection' ? teamCalc(ids).power - pw : 0); // новая тянка проявляется на месте, над силой — разница
    rewardToast(`${$t('{0} в команде', S.CARDS[d.id].name)}`, '', 'toast-team');
  },

  shareCard: (d, el) => shareCard(d.id, el),
  shareBoss: (d, el) => shareCard(d.id, el, false, { step: Number(d.n) || 1 }), // победа над боссом Испытаний — в сторис
  shareOverview: (d, el) => shareOverview(d.kind, el),
  shareStory: (d) => {
    const link = S.me.refLink.startsWith('http') ? S.me.refLink : location.origin;
    try {
      if (tg?.shareToStory && tg.isVersionAtLeast?.('7.8')) {
        // ссылка-кнопка в самой сторис — только у Telegram Premium (без него Telegram ссылки в сторис не пускает)
        const widget = tg.initDataUnsafe?.user?.is_premium && /^https:\/\/t\.me\//.test(link) ? { widget_link: { url: link, name: $t('Играть в UWU') } } : {};
        tg.shareToStory(d.url, { text: `${d.text} ${link}`.slice(0, 200), ...widget });
        return;
      }
    } catch {}
    toast($t('Сторис из игры доступны в новой версии Telegram'), true);
  },
  shareChat: async (d) => {
    const link = S.me.refLink.startsWith('http') ? S.me.refLink : location.origin;
    try {
      if (tg?.shareMessage && tg.isVersionAtLeast?.('8.0')) {
        const r = await api('share/prepare', { url: d.url, caption: `${d.text}\n${link}` });
        tg.shareMessage(r.id); return;
      }
    } catch {}
    tg?.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(d.text)}`);
  },
  openSettings: () => openSettings(),
  // Арт преображённой карты: «Прежний» / «Новый» в её карточке — свайп с дымкой на всех её копиях на экране.
  cardArt: async (d) => {
    const id = d.id, art = Number(d.art) === 1 ? 1 : 2;
    const e = S.me.cards[id];
    if (!e?.red || e.art === art) return;
    const snap = artSnapshot(id);
    haptic('soft');
    await api('card/art', { id, art });
    if (S.lastCard === id && $('.sheet.card-sheet')) openCard(id);
    render();
    playArtSwap(snap, art);
  },
  setVibro: () => { fx.setVibro(!fx.vibro); haptic('medium'); openSettings(); },
  // 5 быстрых нажатий на проводницу в настройках — счётчик кадров и анимаций (проверка нагрева на телефоне)
  perfTap: () => {
    const t = Date.now();
    S.perfTaps = (S.perfTaps || []).filter((x) => t - x < 2500).concat(t);
    if (S.perfTaps.length < 5) return;
    S.perfTaps = [];
    toast(fx.perfHud() ? $t('Счётчик кадров включён') : $t('Счётчик кадров выключен'));
  },
  setLite: () => { fx.setLite(!fx.lite); openSettings(); render(); },
  // «Отключить 18+ арты» (первый арт у всех карт): сразу на экране, сервер запоминает (старый сервер не знает поля — вернётся как было)
  setFirstArt: async () => {
    S.me.firstArt = !firstArt();
    render(); openSettings();
    try { await api('settings', { firstArt: S.me.firstArt }); } catch {}
    render(); openSettings();
  },
  // «Поддержка»: личка владельца в Telegram (S.roster.support), в сообщении уже id, ник и платформа — проще разобраться
  support: () => {
    const url = S.roster?.support;
    if (!url) return;
    const link = `${url}?text=${encodeURIComponent(`${$t('Привет! Пишу из UWU (id {0}, ник {1}, {2}). Что случилось:', S.me?.id ?? '—', S.me?.nick || '—', IN_TG ? tg.platform : $t('браузер'))} `)}`;
    if (IN_TG && tg.openTelegramLink) tg.openTelegramLink(link);
    else window.open(link, '_blank', 'noopener');
  },
  // i18n:off — админка
  admOpen: () => openAdmin(true),
  // возврат звёзд за покупку (game/payments.js refundPurchase): второе нажатие подтверждает
  admRefund: async (d) => {
    const A = admSync(false);
    A.sure = false;
    if (A.refund !== d.c) { A.refund = d.c; return openAdmin(); }
    A.refund = null;
    try {
      const r = await api('admin/refund', { charge: d.c });
      if (r.player) A.target = r.player;
      A.log = r.log;
      A.pay = null; // отчёт «Оплаты» пересчитается при открытии вкладки
      toast(r.text);
      fx.notifyHaptic('success');
    } catch {}
    openAdmin();
  },
  admTab: (d) => {
    const A = admSync();
    A.tab = d.v;
    openAdmin();
    if (A.tab === 'errors' && !A.errors) H.admErrors();
    if (A.tab === 'pay' && !A.pay) H.admPay();
    if (A.tab === 'stats' && !A.stats) H.admStats();
    if (A.tab === 'beta') H.admBeta();
    if (A.tab === 'mail' && !A.mail) H.admMail();
  },
  // закрытый тест (server/game/beta.js): тестеры и «открыть всем»
  admBeta: async () => { const A = admState(); try { const r = await api('admin/beta'); A.beta = r.beta; A.log = r.log; } catch {} openAdmin(); },
  admBetaAdd: async (d) => {
    const A = admSync();
    try {
      const r = await api('admin/beta/add', d?.id ? { id: Number(d.id) } : { q: A.bq });
      if (r.found) A.betaFound = r.found;
      else { A.beta = r.beta; A.log = r.log; A.betaFound = null; A.bq = ''; toast(r.text); fx.notifyHaptic('success'); }
    } catch {}
    openAdmin();
  },
  admBetaDel: async (d) => {
    const A = admSync(false);
    if (A.betaSure !== `del:${d.id}`) { A.betaSure = `del:${d.id}`; return openAdmin(); }
    A.betaSure = '';
    try { const r = await api('admin/beta/remove', { id: Number(d.id) }); A.beta = r.beta; A.log = r.log; toast(r.text); } catch {}
    openAdmin();
  },
  admBetaOpen: async (d) => {
    const A = admSync(false);
    const f = A.beta?.features.find((x) => x.id === d.v);
    if (!f) return;
    if (A.betaSure !== `open:${f.id}`) { A.betaSure = `open:${f.id}`; return openAdmin(); }
    A.betaSure = '';
    try { const r = await api('admin/beta/open', { key: f.id, open: !f.open }); A.beta = r.beta; A.log = r.log; toast(r.text); fx.notifyHaptic('success'); } catch {}
    openAdmin();
  },
  admPay: async () => { const A = admState(); try { A.pay = await api('admin/payments'); } catch {} openAdmin(); },
  admStats: async () => { const A = admState(); try { A.stats = await api('admin/stats'); } catch {} openAdmin(); },
  // рекламный пост с кнопкой на ссылку ad_<код>: бот присылает его в личку (admin/adpost)
  admAdPost: async () => {
    const A = admState();
    A.adCode = ($('#admad')?.value || '').trim();
    try {
      const r = await api('admin/adpost', { code: A.adCode, origin: location.origin });
      A.adCode = r.code; A.adLink = r.link;
      toast('Пост с кнопкой — в чате с ботом');
    } catch {}
    openAdmin();
  },
  // игроки одной рекламной ссылки — по отдельности (admin/adplayers); второе нажатие — свернуть
  admAdPlayers: async (d) => {
    const A = admState();
    if (A.adOpen === d.code) { A.adOpen = null; A.adList = null; return openAdmin(); }
    A.adOpen = d.code; A.adList = null;
    openAdmin();
    try { A.adList = await api('admin/adplayers', { code: d.code }); } catch { A.adOpen = null; }
    openAdmin();
  },
  admErrors: async () => { const A = admState(); try { A.errors = (await api('admin/errors')).groups; } catch {} openAdmin(); },
  admWho: async (d) => {
    const A = admSync();
    A.tab = 'give'; A.q = String(d.id);
    try { A.found = (await api('admin/find', { q: A.q })).list; A.target = A.found[0] || null; } catch {}
    A.buysOpen = true; // пришли из «Оплат» — к его покупкам: список сразу открыт
    openAdmin();
  },
  admFind: async () => {
    const A = admSync();
    try { A.found = (await api('admin/find', { q: A.q })).list; A.target = A.found.length === 1 ? A.found[0] : null; } catch {}
    A.buysOpen = false;
    openAdmin();
  },
  admPick: (d) => { const A = admSync(); A.target = A.found?.find((p) => p.id === Number(d.id)) || null; A.buysOpen = false; openAdmin(); },
  admUnpick: () => { const A = admSync(); A.target = null; openAdmin(); },
  // уровень своей тянки у админа (admLevelHtml в карточке): число из поля → admin/level → карточка заново
  admLevel: async (d) => {
    const id = d.id, inp = $('#admlv');
    const level = Number(String(inp?.value ?? '').trim());
    if (!Number.isInteger(level) || level < 1 || level > ADM_LV_TOP) { toast(ADM_LV_BAD, true); inp?.focus(); return; }
    const r = await api('admin/level', { card: id, level });
    if (S.lastCard === id && $('.sheet.card-sheet')) openCard(id);
    render();
    toast(r.text, false, 'level-toast');
  },
  // покупки игрока за звёзды — свёрнуты под выдачей, чтобы длинный список не уводил её за край экрана
  admBuys: () => { const A = admSync(); A.buysOpen = !A.buysOpen; openAdmin(); },
  admKind: (d) => { const A = admSync(); A.kind = d.v; A.minus = false; openAdmin(); },
  admSign: (d) => { const A = admSync(); A.minus = d.v === '-'; openAdmin(); },
  admCardFind: () => { admSync(); openAdmin(); },
  admCard: (d) => { const A = admSync(); A.card = d.v; openAdmin(); },
  admRar: (d) => { const A = admSync(); A.rarity = d.v; openAdmin(); },
  admFrame: (d) => { const A = admSync(); A.frame = d.v; openAdmin(); },
  admTitle: (d) => { const A = admSync(); A.title = d.v; openAdmin(); },
  admItem: (d) => { const A = admSync(); A.item = d.v; openAdmin(); },
  admItemQ: (d) => { const A = admSync(); A.itemQ = Number(d.v) || 1; openAdmin(); },
  admGive: async () => {
    const A = admSync(false);
    if (!A.target || !A.kinds) return;
    const K = A.kinds.find((k) => k.id === A.kind);
    const n = Math.abs(Math.trunc(Number(String(A.n).replace(/\s/g, '').replace(',', '.'))) || 0);
    const need = (K.max && !n && 'Сколько выдать?') || (K.card && !A.card && 'Выбери тянку') || (K.frame && !A.frame && 'Выбери рамку') || (K.title && !A.title && 'Выбери титул') || (K.item && !A.item && 'Выбери вещь');
    if (need) { A.sure = false; toast(need, true); return openAdmin(); }
    if (!A.sure) { A.sure = true; return openAdmin(); }
    A.sure = false;
    try {
      const d = await api('admin/grant', { to: A.target.id, kind: K.id, n: K.minus && A.minus ? -n : n, card: A.card, rarity: A.rarity, frame: A.frame, title: A.title, item: A.item, q: A.itemQ });
      A.target = d.player; A.log = d.log;
      if (K.frame) A.frame = null;
      if (K.title) A.title = null;
      toast(`${d.text} — ${A.target.nick}`);
      fx.notifyHaptic('success');
      render();
    } catch {}
    openAdmin();
  },
  // почта (game/mail.js): загрузка вкладки, кому, поиск игрока, редкость тянки, английский, «и новым», отправить, отозвать
  admMail: async () => { const A = admState(); try { const r = await api('admin/mail'); A.mail = r.mail; A.log = r.log; } catch {} openAdmin(); },
  admMailTo: (d) => { const f = admMailSync(); f.to = d.v; openAdmin(); },
  admMailFind: async () => {
    const f = admMailSync();
    if (!f.q.trim()) return;
    try { f.found = (await api('admin/find', { q: f.q })).list; } catch { return; }
    if (f.found.length === 1) { f.target = f.found[0]; f.found = null; }
    openAdmin();
  },
  admMailPick: (d) => { const f = admMailSync(); f.target = f.found?.find((p) => p.id === Number(d.id)) || null; f.found = null; openAdmin(); },
  admMailUnpick: () => { const f = admMailSync(); f.target = null; openAdmin(); },
  admMailRar: (d) => { const f = admMailSync(); f.pickRar = d.v; openAdmin(); },
  admMailEn: () => { const f = admMailSync(); f.en = !f.en; openAdmin(); },
  admMailNew: () => { const f = admMailSync(); f.newToo = !f.newToo; openAdmin(); },
  admMailSend: async () => {
    const A = admState(), sure = admMailForm(A).sure;
    const f = admMailSync(true);
    if (!f.title.trim() || !f.body.trim()) { toast('Впиши заголовок и текст', true); return; }
    if (f.to === 'one' && !f.target) { toast('Найди игрока', true); return; }
    if (!sure) { f.sure = true; openAdmin(); return; } // первое нажатие — посмотреть, как увидит игрок
    const body = { to: f.to === 'all' ? 'all' : f.target.id, title: f.title, body: f.body, days: f.days === '' ? undefined : Number(f.days),
      reward: admMailReward(f), newToo: f.newToo, ...(f.en ? { titleEn: f.titleEn, bodyEn: f.bodyEn } : {}) };
    let r;
    try { r = await api('admin/mail/send', body); } catch { f.sure = false; openAdmin(); return; }
    A.mail = r.mail; A.log = r.log;
    A.mf = null; // форма — заново
    toast(r.text); fx.notifyHaptic('success');
    openAdmin();
  },
  admMailRevoke: async (d) => {
    const A = admState(), f = admMailForm(A), id = Number(d.id);
    if (f.revoke !== id) { admMailSync(); f.revoke = id; openAdmin(); return; }
    let r;
    try { r = await api('admin/mail/revoke', { id }); } catch { f.revoke = 0; openAdmin(); return; }
    A.mail = r.mail; A.log = r.log; f.revoke = 0;
    toast(r.text);
    openAdmin();
  },
  // i18n:on
  setMusic: () => { snd.setMusic(!snd.musicOn); openSettings(); },
  setSound: () => { snd.setSound(!snd.soundOn); openSettings(); },
  setHints: () => { tut.setHints(!tut.hintsOn()); openSettings(); },
  setLang: (d) => {
    if (!d.l || d.l === lang()) return;
    saveLang(d.l);
    // ?lang= в адресе важнее выбора — убираем его, иначе после перезапуска вернётся прежний язык
    const u = new URL(location.href);
    if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); location.replace(u.href); } else location.reload();
  },
  setNotify: async () => { await api('settings', { notify: !S.me.settings?.notify }); openSettings(); },
  setGNotify: async () => { await api('settings', { gnotify: S.me.settings?.gnotify === false }); openSettings(); },
  tixBuy: async (d, el) => {
    const at = el.getBoundingClientRect();
    const r = await api('shop/tickets', { kind: d.kind, n: Number(d.n) });
    rewardToast(`+${r.n} ${pl(r.n, 'билет', 'билета', 'билетов')} ${d.kind === 'verse' ? $t('баннера') : $t('стандартного пака')}`, $t('Билеты куплены'), d.kind === 'verse' ? 'ticket-verse' : 'ticket-std');
    fx.claimBurst(at, d.kind === 'verse' ? '#c98bff' : '#8fd3ff');
    render();
  },
  subInfo: () => { openSheet(subInfoHtml()); haptic('soft'); },
  gTab: (d) => { const changed = S.gTab !== d.t; S.gTab = d.t; render(changed); haptic('soft'); },
  gBanner: (d) => { if (bannerSel().verse === d.v) return; S.gBanner = d.v; S.bhOff = 0; S.gbSwap = true; render(); haptic('soft'); },
  gachaRates: () => { openSheet(gachaRatesHtml()); haptic('soft'); loadPullHistory(); },
  // листалка истории круток: страница — на месте, без нового окна; окно едет к заголовку истории
  phPage: (d) => {
    const box = document.getElementById('pull-hist');
    if (!box) return;
    PH.page += Number(d.d) || 0;
    box.innerHTML = pullHistHtml();
    haptic('soft');
    document.querySelector('#overlay .ph-h')?.scrollIntoView({ block: 'start', behavior: fx.reduced ? 'auto' : 'smooth' });
  },
  // путь наград (road.js); сервер без него (старый) — прежний список островов
  islandMap: () => { if (!road.open()) openSheet(islandMapHtml()); haptic('soft'); },
  tipHide: (d) => { try { localStorage.setItem(d.k, '1'); } catch {} render(); },
  rwTab: (d) => { const dir = tabDir('rwTab', d.t); const changed = S.rwTab !== d.t; S.rwTab = d.t; render(); haptic('soft'); if (changed) animIn('.rw-hub', dir); },
  boxOpen: async (d, el) => {
    if (S.openingBox) return;
    S.openingBox = true;
    try {
      const at = el.getBoundingClientRect();
      const label = S.me.daily.boxBonus ? $t('Второй сундук') : $t('Сундук дня');
      const r = await api('daily/box');
      const g = r.reward;
      const icon = RW(g.ticketsVerse ? 'ticket-verse' : g.ticketsStd ? 'ticket-std' : fx.sparkKey(g.iskry));
      const text = g.iskry ? `+${fmt(g.iskry)} ${pl(g.iskry, 'искра', 'искры', 'искр')}` : g.ticketsVerse ? `${$t('Крутки баннера ×{0}', g.ticketsVerse)}` : `${$t('Стандартная крутка ×{0}', g.ticketsStd)}`;
      await fx.chestOpen({ icon, text, label, cheer: label === $t('Второй сундук') ? $t('Это от «Блеска»!') : S.me.daily.boxBonus ? $t('А вот и второй сундук!') : $t('Завтра будет ещё!') });
      render();
      claimFx(at, g);
      ny?.after(r.ny); // новогодний ивент: сундук дня — половина условия огня гирлянды
    } finally { S.openingBox = false; }
  },
  claims: () => openClaims(),
  claimPick: async (d) => {
    const r = await api('claim/resolve', { claimId: Number(d.claim), cardId: d.id });
    const card = S.CARDS[d.id];
    const shards = r.full ? S.roster.rarity[card.rarity].unlock : r.count;
    cardToast(d.id, shards, { unlocked: r.unlocked });
    render();
    if (r.unlocked) showUnlock(d.id);
    if (road.afterPick()) return; // выбор, открытый из пути наград: следующая награда пути или обратно в путь
    if (S.me.claims.length) openClaims(); else closeSheet();
  },
  loginClaim: async (d, el) => { const at = el.getBoundingClientRect(); const idx = S.me.login.idx; const r = await api('login/claim'); flashJust('justLogin', idx); rewardToast(rewardSummary(r), `${$t('Награда за вход · день {0}', r.day)}`, 'calendar'); render(); claimFx(at, r); if (r.picks) openClaims(); },
  taskClaim: async (d, el) => {
    const at = el.getBoundingClientRect(); const r = await api('task/claim', { id: d.id }); flashJust('justTask', d.id);
    // «Забрать всё» (id 'ready'): с бонусом — «Все задания дня» мешочком, иначе — розеткой, сколько заданий
    const bonus = d.id === 'all' || r.bonus;
    rewardToast(rewardSummary(r), bonus ? $t('Все задания дня') : d.id === 'ready' && r.tasks > 1 ? $t('Задания выполнены: {0}', r.tasks) : $t('Задание выполнено'), bonus ? 'pouch' : 'task-done');
    render(); claimFx(at, r);
    ny?.after(r.ny); // новогодний ивент: снежинки за задание
  },
  // невыполненное задание — туда, где его делать (TASK_GO): бои и навыки — к «На сцену!» с подсветкой, прокачка — коллекция, пак — крутки
  taskGo: (d) => {
    const to = TASK_GO[d.id];
    if (to === 'collection') return H.tab({ t: 'collection', col: 'cards' });
    if (to === 'gacha') return H.tab({ t: 'gacha' });
    const b = $('.fight-btn');
    if (!b) return;
    b.scrollIntoView({ behavior: fx.reduced ? 'auto' : 'smooth', block: 'center' });
    b.classList.remove('fb-hint'); void b.offsetWidth; b.classList.add('fb-hint');
    haptic('soft');
  },
  newbieClaim: async (d, el) => { const at = el.getBoundingClientRect(); const r = await api('newbie/claim', { day: Number(d.day) }); render(); claimFx(at, r); openClaims(); rewardToast(rewardSummary(r), `${$t('Путь новичка · день {0}', d.day)}`, 'gift'); },
  leaderboard: () => p2.openLeaderboard(),
  playerOpen: (d) => p2.openPlayer(Number(d.id)),

  // Покупка в лавке видна сразу, не дожидаясь сервера: раньше было два запроса подряд (покупка и вся лавка заново),
  // и через туннель карта «покупалась» секунду-полторы. Сервер не согласился — откатываем и перечитываем лавку.
  // окно товара Лавки (нажатие по карте на полке); «не хватает искр» — пополнение; ряд разделов — к разделу
  shopItem: (d) => { const h = shopItemHtml(Number(d.i)); if (h) { openSheet(h); $('#overlay .sheet')?.classList.add('fg-sh'); haptic('soft'); } }, // fg-sh — крестик 40 px
  topUp: (d) => openTopUp(Number(d.need) || 1, $t('Для этой покупки нужно ещё')),
  shopGo: (d) => document.getElementById(`sh-${d.s}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }),
  shopBuy: async (d, el) => {
    if (el?.closest('#overlay')) closeSheet(); // купили из окна товара
    const i = Number(d.i), slot = S.shop?.slots?.[i];
    if (!slot || slot.bought) return;
    const at = el.getBoundingClientRect();
    const src = flyCardSrc($(`.sv-card[data-i="${i}"] .card`)); // второй разбор, п. 10: копия карты для полёта в «Коллекцию» — до перерисовки
    slot.bought = true; S.me.iskry -= slot.price; S.justSold = i;
    if (!slot.price) S.me.shopGift = false; // подарок дня забран — точка на «Магазине» гаснет сразу
    render(); fx.claimBurst(at);
    setTimeout(() => { if (S.justSold === i) S.justSold = null; }, 1200);
    let r;
    try { r = await api('shop/buy', { i }); } catch (e) {
      S.justSold = null;
      S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop); // там снова «не куплено» и верные искры
      render(); throw e;
    }
    if (src && !r.unlocked) fx.cardsTo([src], navCollection, pullFlyLabel([{ id: r.id, unlocked: r.unlocked, shards: r.count }]));
    cardToast(r.id, r.count, { unlocked: r.unlocked });
    if (r.unlocked) showUnlock(r.id);
  },
  shopRefresh: async (d, el) => { el.classList.add('spinning'); $('.sv-scene')?.classList.add('swap-out'); const [, ] = await Promise.all([api('shop/refresh'), new Promise((r) => setTimeout(r, 380))]); S.shop = await api('shop'); S.shopSwap = true; render(true); setTimeout(() => { S.shopSwap = false; }, 1200); rewardToast($t('Витрина обновлена'), '', 'toast-refresh'); },
  shopWeekly: async (d, el) => {
    const w = S.shop?.weekly;
    if (!w || w.bought) return;
    const at = el.getBoundingClientRect();
    w.bought = true; S.me.iskry -= w.price; // как и в лавке — сразу, сервер подтвердит
    render(); fx.claimBurst(at, '#ec8fff');
    let r;
    try { r = await api('shop/weekly', { id: w.id }); } catch (e) {
      S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
      render(); throw e;
    }
    // второй разбор, п. 1: после ответа — перерисовать (полоска «0 из 6» стояла до перехода на другую вкладку); п. 10 — карта летит в «Коллекцию»
    const src = flyCardSrc($('.wk2-card .card'));
    render();
    if (src && !r.unlocked) fx.cardsTo([src], navCollection, pullFlyLabel([{ id: w.id, unlocked: r.unlocked, shards: r.count || 1 }]));
    cardToast(w.id, r.count || 1, { unlocked: r.unlocked });
    if (r.unlocked) showUnlock(w.id);
  },
  shopEssence: async (d, el) => {
    const r = await api('shop/essence');
    fx.claimBurst(el.getBoundingClientRect(), '#ff4a5c');
    rewardToast(`${$t('+{0} эссенции', r.essence)}`, '', 'essence');
    S.shop = await api('shop', {}, { silent: true }).catch(() => S.shop);
    render();
  },
  // цена товара за звёзды: если сервер принимает и деньги (roster.pay, public/pay.js) — сначала окно «Как оплатить?»
  // (звёзды, СБП и карты РФ, PayPal и иностранные карты), иначе — сразу счёт за звёзды, как раньше
  buyPack: async (d) => (pay.on() ? pay.pick(d.id) : H.buyStars(d)),
  buyStars: async (d) => {
    // после оплаты — сцена покупки: пак раскрывается, искры летят в счётчик в шапке
    // акция-конструктор: набор из оставленных частей (bd.eff) — его цена в счёте, его награды в сцене; в запросе — parts
    const pack = bd.eff(S.shop?.packs?.find((p) => p.id === d.id));
    const scene = (iskry) => packScene(d.id, iskry, pack);
    buyMark(); // вещь наугад: что было до покупки
    if (!IN_TG || S.roster.testPurchases) {
      const r = await api('stars/dev-buy', { pack: d.id, ...bd.args(pack) });
      closeSheet(); // если покупали из окна «Не хватает искр»
      await scene(r.iskry || 0);
      S.shop = await api('shop'); render();
      if (r.picks) openClaims();
      return;
    }
    const paidBefore = S.me?.paid || 0;
    const { link } = await api('stars/invoice', { pack: d.id, ...bd.args(pack) });
    tg.openInvoice(link, async (status) => {
      if (status === 'paid') {
        closeSheet();
        // покупку зачисляет вебхук бота — ждём, пока она дойдёт (до ~12 с), иначе профиль ещё без неё
        // (старый сервер не присылает paid — не ждём)
        for (let i = 0; i < 16 && (S.me?.paid ?? paidBefore + 1) <= paidBefore; i++) {
          await new Promise((r) => setTimeout(r, 750));
          await api('me', {}, { silent: true }).catch(() => {});
        }
        await scene(pack ? pack.iskry * (pack.double ? 2 : 1) : 0);
        S.shop = await api('shop'); render(); if (S.me.claims.length) openClaims();
      }
      else if (status === 'failed') toast($t('Оплата не прошла'), true);
    });
  },


  editNick: () => openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Ник')}</h2>
    <input class="field" id="nickin" maxlength="16" value="${esc(S.me.nick)}">
    <div class="small muted" style="margin:6px 0 12px">${S.me.profile.nickChanges ? `${$t('Смена стоит {0} {1}, не чаще раза в {2} {3}.', S.roster.profile.nickChangeCost, pl(S.roster.profile.nickChangeCost, 'искру', 'искры', 'искр'), S.roster.profile.nickChangeDays, pl(S.roster.profile.nickChangeDays, 'день', 'дня', 'дней'))}` : $t('Первая смена бесплатная.')}</div>
    <button class="btn primary block" data-a="saveNick">${$t('Сохранить')}</button>`),
  saveNick: async () => {
    const inPe = !!$('#overlay .pe-sh');
    await api('nick', { nick: $('#nickin').value });
    if (inPe) { render(); openProfEdit('nick'); } else { closeSheet(); render(); }
    rewardToast($t('Ник сохранён'), '', 'toast-nick');
  },
  pickAvatar: () => {
    const back = peFrom();
    const open = () => { openPicker({ title: $t('Аватар — карта коллекции'), ids: unlockedIds(), action: 'setAvatar' }); if (back) $('#overlay .sheet')?.classList.add('pe-pick'); };
    back ? sheetSwap(open) : open();
  },
  setAvatar: async (d) => { const back = S.peBack; await api('profile', { avatar: d.id }); peDone(back, 'avatar'); rewardToast($t('Аватар обновлён'), '', 'toast-avatar'); },
  pickTitle: () => {
    const back = peFrom();
    if (back) return sheetSwap(() => { H.pickTitleSheet(); $('#overlay .sheet')?.classList.add('pe-pick'); });
    H.pickTitleSheet();
  },
  pickTitleSheet: () => {
    const p = S.me.profile;
    const locked = verseProgress().filter((x) => !p.titles.includes(`verse_${x.v.id}`)).sort((a, b) => b.have / b.total - a.have / a.total);
    // «За достижения» (18.11.2026): что ещё не получено — условие, прогресс и награда (me.titleGoals); ближе к цели — выше
    const goals = (S.me.titleGoals || []).slice().sort((a, b) => b.have / b.need - a.have / a.need);
    openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button>
      <div class="tp-prev"><span class="tp-lbl">${$t('Так тебя видят другие')}</span><b class="${p.nickColor ? 'nick-color' : ''}">${esc(S.me.nick)}</b>${titlePlate(p.title, esc(p.titleName))}</div>
      <h3 class="tp-h">${$t('Твои титулы')} <small>${p.titles.length}</small></h3>
      <div class="tp-own wf-box">${p.titles.map((k, i) => `<div class="tp-cell${p.title === k ? ' on' : ''}${k.startsWith('verse_') || p.titleNames[k].length > 17 ? ' wide' : p.titleNames[k].length > 14 ? ' long' : ''}" style="--k:${i}"><button class="tp-t ${p.title === k ? 'on' : ''}" data-a="setTitle" data-k="${k}" aria-pressed="${p.title === k}">${titlePlate(k, esc(p.titleNames[k]))}</button>${wf.mark('title', k, p.titleNames[k])}</div>`).join('')}</div>
      ${goals.length ? `<h3 class="tp-h">${$t('За достижения')} <small>${goals.length}</small></h3>
      <div class="tp-lock tp-ach wf-box">${goals.map((g, i) => `<div class="tp-l tp-a" data-a="wfOpen" style="--k:${i};--vc:#c98bff;--p:${(g.have / g.need).toFixed(3)}"><i class="tp-vi">${IC('medal')}</i><div class="grow">${titlePlate(g.k, esc(g.name), 'tp-gp')}<span class="tp-how">${wf.titleLine(g.k)}</span><i class="tp-bar"><i></i></i>${g.reward ? `<span class="tp-rw">${levelRewardPills(g.reward).map((x) => `<i>${x}</i>`).join('')}</span>` : ''}</div><span class="tp-side"><small>${fmt(g.have)}/${fmt(g.need)}</small>${wf.mark('title', g.k, g.name)}</span></div>`).join('')}</div>` : ''}
      ${locked.length ? `<h3 class="tp-h">${$t('Ещё можно получить')} <small>${$t('собери верс целиком')}</small></h3>
      <div class="tp-lock wf-box">${locked.map((x, i) => `<div class="tp-l" data-a="wfOpen" style="--k:${i};--vc:${x.v.color};--p:${(x.have / x.total).toFixed(3)}"><i class="tp-vi">${VICON(x.v.id)}</i><div class="grow"><b>${$t('Знаток «{0}»', esc(x.v.name))}</b><i class="tp-bar"><i></i></i></div><small>${x.have}/${x.total}</small>${wf.mark('title', `verse_${x.v.id}`, $t('Знаток «{0}»', x.v.name))}</div>`).join('')}</div>` : ''}
      <div class="small muted tp-note">${$t('Титулы дают собранные версы, сезоны, достижения и приглашённые друзья.')}</div>`);
  },
  pickFrame: () => {
    const back = peFrom();
    if (back) return sheetSwap(() => { H.pickFrameSheet(); $('#overlay .sheet')?.classList.add('pe-pick'); });
    H.pickFrameSheet();
  },
  pickFrameSheet: () => {
    const p = S.me.profile;
    const ava = (f, fx) => `<div class="prof-ava fr-prev${frameCls(f)}" aria-hidden="true">${fx ? frameFx(f) : ''}${playerAvaCard(myAva(), { preview: true, noVerse: true })}</div>`; // fx — анимация у надетой
    const own = Object.entries(FRAMES).filter(([k]) => p.frames.includes(k));
    // рамки островов, которых в игре ещё нет (game/opening.js на сервере), и прошедших сезонов (получить их уже негде) не показываем
    const lock = Object.entries(FRAMES).filter(([k, f]) => !p.frames.includes(k) && !f.promo && !wf.seasonOver(k) && !(f.group === 'islands' && f.island >= (S.roster?.islands?.length || 0)));
    const on = (k) => (k ? p.frame === k : !p.frame);
    const opt = (k, name) => `<div class="frame-cell"><button class="frame-opt ${on(k) ? 'on' : ''}" data-a="setFrame" data-f="${k || ''}">${on(k) ? $t('<em class="fr-on">надета</em>') : ''}${ava(k, on(k))}<b>${name}</b></button>${k ? wf.mark('frame', k, name) : ''}</div>`;
    openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Рамка')}</h2>
      <h3 class="tp-h">${$t('Твои рамки')} <small>${own.length}</small></h3>
      <div class="frame-list wf-box">${opt(null, $t('Без рамки'))}${own.map(([k, f]) => opt(k, f.name)).join('')}</div>
      ${lock.length ? `<h3 class="tp-h">${$t('Можно получить')} <small>${lock.length}</small></h3>
      <div class="frame-list wf-box">${lock.map(([k, f]) => `<div class="frame-cell"><div class="frame-opt locked" data-a="wfOpen"><i class="fr-lock" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 10V8a5 5 0 0110 0v2"/><rect x="5" y="10" width="14" height="10" rx="2.5"/></svg></i>${ava(k)}<b>${f.name}</b><small>${wf.frameLine(k)}</small></div>${wf.mark('frame', k, f.name)}</div>`).join('')}</div>` : ''}`);
  },
  // вкладка «Эмодзи» (26.11.2026): «в руку» — на место; см. emotesPage
  emPick: (d) => {
    const id = d.e, deck = emoDeck();
    if (!emoMine().includes(id)) return;
    if (S.emPick?.e === id) { S.emPick = null; emSync(); return; }
    if (!deck.includes(id) && deck.length < EMO_DECK_MAX) { S.emPick = null; emSave([...deck, id], id); return; }
    S.emPick = { e: id, from: deck.includes(id) ? 'deck' : 'col' };
    emSync(id, 'hand');
    // места колоды ушли за верх экрана — подъехать к ним, как в Clash Royale: эмодзи «в руке», колода перед глазами
    const row = $('#content .ux-em-slots');
    if (row && row.getBoundingClientRect().top < 62) $('#content .ux-em-deck')?.scrollIntoView({ block: 'start', behavior: fx.reduced ? 'auto' : 'smooth' });
  },
  emSlot: (d) => {
    const i = Number(d.i), deck = emoDeck(), p = S.emPick;
    if (p) {
      const next = [...deck], j = next.indexOf(p.e);
      if (i >= next.length) { if (j >= 0) next.splice(j, 1); next.push(p.e); } // свободное место — в конец ряда
      else if (j >= 0) [next[i], next[j]] = [next[j], next[i]];
      else next[i] = p.e;
      S.emPick = null;
      emSave(next, p.e, 'slot');
      return;
    }
    if (!deck[i]) return;
    S.emPick = { e: deck[i], from: 'deck' };
    emSync(deck[i], 'slot');
  },
  emUnslot: () => { const p = S.emPick, deck = emoDeck(); if (!p || deck.length <= 1) return; S.emPick = null; emSave(deck.filter((e) => e !== p.e)); },
  emCancel: () => { S.emPick = null; emSync(); },
  emLocked: (d) => { const im = $(`#content .ux-em-t[data-e="${d.e}"] img`); if (im) emoLiveImg(im, d.e, true); toast($t('Этот набор — в акции в магазине')); },
  // фон профиля и витрина из набора акции (26.11.2026): окно выбора — как у рамок, «Обычный» и свои
  pickBg: () => H.pickLook('bg'),
  pickStage: () => H.pickLook('stage'),
  pickLook: (kind) => {
    const back = peFrom();
    if (back) return sheetSwap(() => { H.pickLookSheet(kind); $('#overlay .sheet')?.classList.add('pe-pick'); });
    H.pickLookSheet(kind);
  },
  pickLookSheet: (kind) => {
    const p = S.me.profile, cur = kind === 'bg' ? p.bg : p.stage;
    const own = ((kind === 'bg' ? p.bgs : p.stages) || []).filter((k) => lookOf(k, kind));
    const on = (k) => (k ? cur === k : !lookOf(cur, kind));
    const opt = (k) => `<button class="lk-opt ${kind}${on(k) ? ' on' : ''}" data-a="setLook" data-kind="${kind}" data-k="${esc(k || '')}">`
      + `<span class="lk-pv ${kind}" style="background-image:url('${lookImg(k, kind)}')" aria-hidden="true"></span>`
      + `<b>${esc(lookName(k, kind))}</b>${on(k) ? `<em class="fr-on">${kind === 'bg' ? $t('надет') : $t('надета')}</em>` : ''}</button>`;
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${ICON.close}</button><h2>${kind === 'bg' ? $t('Фон профиля') : $t('Витрина')}</h2>
      <p class="lk-note">${kind === 'bg' ? $t('Фон паспорта в профиле — его видят все, кто открывает твой профиль') : $t('Сцена для трёх карт витрины — её видят все, кто открывает твой профиль')}</p>
      <div class="lk-list ${kind}">${opt(null)}${own.map(opt).join('')}</div>`);
  },
  setLook: async (d) => {
    const back = S.peBack, kind = d.kind === 'stage' ? 'stage' : 'bg';
    await api('profile', { [kind]: d.k || null });
    peDone(back, kind);
    rewardToast(kind === 'bg' ? $t('Фон профиля обновлён') : $t('Витрина профиля обновлена'), '', kind === 'bg' ? 'picture' : 'toast-showcase');
  },
  // «Надеть всё»: рамка, титул, фон и витрина набора акции разом (один запрос profile)
  lookAll: async (d) => {
    const l = LOOK_SETS[d.k];
    if (!l) return;
    await api('profile', { frame: l.frame, title: l.title, bg: l.bg, stage: l.stage });
    render(); openProfEdit('frame');
    rewardToast($t('Набор «{0}» надет', $t(l.name)), '', 'toast-frame');
  },
  setFrame: async (d) => { const back = S.peBack; await api('profile', { frame: d.f || null }); peDone(back, 'frame'); rewardToast(d.f ? `${$t('Рамка «{0}»', FRAMES[d.f].name)}` : $t('Рамка снята'), '', 'toast-frame'); },
  levelInfo: () => { openSheet(levelInfoHtml()); haptic('soft'); },
  profEdit: () => { openProfEdit(); haptic('soft'); },
  toggleAvaTg: async () => { await api('profile', { avaTg: S.me.profile.avaTg === false }); render(); openProfEdit('tg'); haptic('soft'); },
  // искры в верхней панели → магазин, к разделу «Искры» (он ниже витрины; магазин может ещё грузиться; до 20.11.2026 —
  // «Искры за Telegram Stars»: «за Telegram Stars» хозяин игры убрал вместе с ценами в рублях — для проверки ЮKassa)
  goIskry: () => {
    closeSheet();
    if (S.tab !== 'shop') { S.tab = 'shop'; S.shop = null; render(); tut.emit('tab:shop'); }
    haptic('soft');
    const t0 = Date.now();
    const find = () => {
      const panel = document.querySelector('.stars-panel');
      if (!panel) { if (Date.now() - t0 < 4000) setTimeout(find, 100); return; }
      const box = panel.closest('.content');
      if (!box) return;
      const target = () => Math.max(0, box.scrollTop + panel.getBoundingClientRect().top - box.getBoundingClientRect().top - 8);
      box.scrollTo({ top: target(), behavior: fx.reduced ? 'auto' : 'smooth' });
      // плавная прокрутка не везде доезжает, а витрина выше может догрузиться и сдвинуть раздел — досчитываем
      // (дважды, и только если игрок сам не начал листать)
      let touched = false;
      const stop = () => { touched = true; };
      box.addEventListener('touchstart', stop, { once: true, passive: true });
      box.addEventListener('wheel', stop, { once: true, passive: true });
      const fix = () => { const top = target(); if (!touched && panel.isConnected && Math.abs(box.scrollTop - top) > 12) box.scrollTop = top; };
      setTimeout(fix, 750);
      setTimeout(fix, 1600);
      panel.classList.remove('focus'); void panel.offsetWidth; panel.classList.add('focus');
    };
    setTimeout(find, 60);
  },
  verseGo: (d) => { S.tab = 'collection'; S.colTab = 'cards'; S.fVerse = d.v; S.fRarity = 'all'; render(); },
  setTitle: async (d) => { const back = S.peBack; await api('profile', { title: d.k }); peDone(back, 'title'); rewardToast($t('Титул обновлён'), '', 'toast-title'); },
  showcaseSlot: (d) => { S.showcaseSlot = Number(d.i); openPicker({ title: `${$t('Витрина, место {0}', Number(d.i) + 1)}`, ids: unlockedIds(), action: 'setShowcase' }); },
  setShowcase: async (d) => {
    const sc = [...S.me.profile.showcase].filter((x) => x !== d.id);
    sc.splice(Math.min(S.showcaseSlot, sc.length), 0, d.id);
    await api('profile', { showcase: sc.slice(0, 3) });
    scHintOff();
    closeSheet(); render();
    rewardToast($t('Витрина профиля обновлена'), '', 'toast-showcase');
  },
  // второй разбор профиля (17.11.2026)
  profLeaders: () => p2.openLeaderboard('trophies'),
  profLikes: () => { const n = S.me.likes || 0; p2.openLeaderboard('likes'); if (!n) rewardToast($t('Лайки ставят за витрину — поставь в неё лучших тянок'), '', 'toast-showcase'); },
  profTop: () => { S.fRarity = 'all'; S.fVerse = 'all'; S.cSort = 'rarity'; S.cOwned = true; H.tab({ t: 'collection', col: 'cards' }); },
  // пояснение к плитке статистики — пузырь над ней (стили #stat-tip из боя), гаснет сам или от следующего касания
  profTip: (d, el) => {
    hideStatTip();
    const tip = document.createElement('div');
    tip.id = 'stat-tip'; tip.textContent = d.tip; document.body.append(tip);
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, below = r.top - h - 12 < 8;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${below ? r.bottom + 10 : r.top - h - 10}px`;
    tip.classList.add(below ? 'below' : 'above');
    tip._t = setTimeout(hideStatTip, 4200);
  },
  battleHistory: async () => { let r; try { r = await api('battles/history', {}, { silent: true }); } catch { return; } openSheet(battleHistoryHtml(r.items || [])); },
  // витрина в одно нажатие: три самые редкие и сильные тянки, лучшая — в середину (золотой пьедестал)
  showcaseBest: async () => {
    const m = S.me;
    const ids = Object.keys(m.cards).filter((id) => m.cards[id]?.unlocked && S.CARDS[id])
      .sort((a, b) => rIdx(S.CARDS[a].rarity) - rIdx(S.CARDS[b].rarity) || (m.cards[b].stats?.beauty || 0) - (m.cards[a].stats?.beauty || 0)).slice(0, 3);
    if (!ids.length) return;
    const sc = ids.length === 3 ? [ids[1], ids[0], ids[2]] : ids;
    if (sc.join() === m.profile.showcase.filter(Boolean).slice(0, 3).join()) { toast($t('Лучшие уже на витрине')); return; }
    await api('profile', { showcase: sc });
    scHintOff(); render();
    rewardToast($t('Витрина профиля обновлена'), '', 'toast-showcase');
  },
  shareProfile: (d, el) => shareOverview('profile', el),
  // почта (17.11.2026): список, письмо (прочитано — без перерисовки страницы), «Забрать», «Забрать всё»
  mailOpen: async () => {
    let r;
    try { r = await api('mail'); } catch { return; }
    S.mail = r.list || [];
    openSheet(mailListHtml(S.mail));
    mailRecount();
  },
  mailLetter: async (d) => {
    const m = S.mail?.find((x) => x.id === Number(d.id));
    if (!m) return;
    openSheet(mailLetterHtml(m));
    if (!m.read) { m.read = true; mailRecount(); try { await api('mail/read', { id: m.id }, { silent: true }); } catch {} }
  },
  mailClaim: async (d, el) => {
    const at = el.getBoundingClientRect();
    let r;
    try { r = await api('mail/claim', { id: Number(d.id) }); } catch { return; }
    const m = S.mail?.find((x) => x.id === Number(d.id));
    if (m) { m.claimed = true; m.read = true; }
    render();
    claimFx(at, r.got); fx.notifyHaptic('success');
    mailRecount();
    // подарок за звёзды (20.11.2026): письмо остаётся на экране — коробка открывается, из неё поднимается товар; тянка
    // стартового набора — выбором чуть позже, «Блеск» и пропуск — плашкой с тем, что получено
    if (m?.reward?.pack) {
      S.mailJust = m.id;
      openSheet(mailLetterHtml(m));
      S.mailJust = null;
      snd.sfx('chestOpen');
      sg.claimed(r.got);
      if (r.got?.picks?.length) setTimeout(() => { if ($('#overlay .ml-gift')) openClaims(); }, fx.reduced ? 0 : 1100);
      return;
    }
    if (r.got?.picks?.length) { openClaims(); return; } // тянка на выбор — сразу выбор
    if (m) openSheet(mailLetterHtml(m));
  },
  mailClaimAll: async (d, el) => {
    const at = el.getBoundingClientRect();
    let r;
    try { r = await api('mail/claim-all'); } catch { return; }
    // подарок, который сейчас не забрать (m.wait), остаётся ждать — сервер его не трогал
    for (const m of S.mail || []) if (m.reward && !m.claimed && !m.wait) { m.claimed = true; m.read = true; }
    render();
    claimFx(at, r.got); fx.notifyHaptic('success');
    mailRecount();
    sg.claimed(r.got); // подарки за звёзды: «Блеск» до …, пропуск открыт, стартовый набор
    if (r.got?.picks?.length) { openClaims(); return; }
    openSheet(mailListHtml(S.mail || []));
  },
  // Приглашение в гильдию (22.11.2026, письмо — mailInviteCard). «Вступить» — и из письма, и из карточки гильдии, открытой
  // из письма: почта закрывается, вкладка «Гильдия» со страницей гильдии из ответа (gd.joinedByInvite — как после guild/join),
  // праздник; остальные приглашения теперь «нельзя» — список писем перечитается при следующем открытии почты
  mailInvJoin: async (d, el) => {
    const id = Number(d.id);
    if (el) el.disabled = true;
    let r;
    try { r = await api('mail/invite', { id, answer: 'join' }); } catch {
      if (el?.isConnected) el.disabled = false;
      // отказ (мест не стало, пауза после выхода…) — письмо перечитывается: в нём будет, почему сейчас нельзя
      try { S.mail = (await api('mail', {}, { silent: true })).list || []; } catch { return; }
      const m = S.mail.find((x) => x.id === id);
      if (m && $('#overlay .ml-ginv')) openSheet(mailLetterHtml(m));
      return;
    }
    const name = r.letter?.invite?.guild?.raw?.name || '';
    S.mail = null;
    gd.joinedByInvite(r);
    H.tab({ t: 'guild' });
    fx.notifyHaptic('success');
    if (!document.documentElement.classList.contains('lite')) fx.celebrate('#c27bff'); // «меньше движения» — fx сам без вспышки
    toast($t('Ты в гильдии «{0}»', name || S.guild?.guild?.name || ''));
  },
  // «Отказаться» — вторым нажатием (первое спрашивает «Точно отказаться?», через 3,5 с кнопка возвращается сама); письмо
  // меняется на месте — «Ты отказался»
  mailInvNo: async (d, el) => {
    if (!el.classList.contains('ask')) {
      el.classList.add('ask'); el.dataset.lbl = el.textContent; el.textContent = $t('Точно отказаться?');
      el._t = setTimeout(() => { el.classList.remove('ask'); el.textContent = el.dataset.lbl; }, 3500);
      return;
    }
    clearTimeout(el._t);
    el.disabled = true;
    let r;
    try { r = await api('mail/invite', { id: Number(d.id), answer: 'no' }); } catch { if (el.isConnected) el.disabled = false; return; }
    const m = S.mail?.find((x) => x.id === Number(d.id));
    if (m && r.letter) Object.assign(m, r.letter, { read: true });
    mailRecount();
    if (m) openSheet(mailLetterHtml(m));
  },
  // «Посмотреть гильдию» — её карточка, внизу «‹ К письму» и (письмо ждёт ответа) «Вступить» по этому письму
  mailInvGuild: (d) => {
    const m = S.mail?.find((x) => x.id === Number(d.id)), v = m?.invite;
    if (!v?.guild?.id) return;
    return gd.cardFor(v.guild.id, { mail: m.id, by: m.raw.from, why: v.state === 'open' ? '' : v.why || invState(v.state) });
  },
  // из карточки гильдии — обратно к письму (список писем мог устареть — тогда почта перечитывается)
  mailInvBack: async (d) => {
    if (!S.mail?.some((x) => x.id === Number(d.id))) { try { S.mail = (await api('mail')).list || []; } catch { return; } }
    const m = S.mail.find((x) => x.id === Number(d.id));
    if (m) openSheet(mailLetterHtml(m)); else H.mailOpen();
  },
  refRewards: async () => { if (!S.ref) { try { S.ref = await api('ref'); } catch { return; } } openSheet(refRewardsHtml()); },
  copyRef: async () => { try { await navigator.clipboard.writeText(S.me.refLink); toast($t('Ссылка скопирована')); } catch { toast($t('Скопируй вручную'), true); } },
  // Telegram 8.0+: сообщение-приглашение с картинкой и кнопкой «Забрать подарок» (готовит бот: share/prepare, kind
  // invite). Старый Telegram, нет бота или сервер ещё старый — ссылка с текстом, как раньше.
  shareRef: async () => {
    if (IN_TG && tg?.shareMessage && tg.isVersionAtLeast?.('8.0')) {
      try {
        const r = await api('share/prepare', { kind: 'invite', origin: location.origin }, { silent: true });
        if (r?.id) { tg.shareMessage(r.id); return; }
      } catch {}
    }
    const text = $t('Залетай собирать тянок и битвы красоты! По моей ссылке — 10 круток сразу');
    const url = `https://t.me/share/url?url=${encodeURIComponent(S.me.refLink)}&text=${encodeURIComponent(text)}`;
    if (IN_TG) tg.openTelegramLink(url); else { navigator.clipboard?.writeText(S.me.refLink); toast($t('Вне Telegram: ссылка скопирована')); }
  },
  // Повторное обучение идёт и без сервера: награды за повтор нет, сохранять нечего.
  tutRestart: async () => { try { await api('tutorial/restart', {}, { silent: true }); } catch {} closeSheet(); S.tab = 'arena'; render(); tut.start(0); },
  devGrant: async (d) => { await api('dev/grant', d.k === 'iskry' ? { iskry: 10000 } : d.k === 'frames' ? { frames: true } : { verse: 10 }); render(); },
  devSwitch: () => openSheet(`<button class="x" data-a="closeSheet">${ICON.close}</button><h2>${$t('Тестовый игрок')}</h2>
    <div class="small muted" style="margin-bottom:8px">${$t('Сейчас: {0}. Новый номер — новый игрок. Чтобы проверить рефералку, открой ссылку вида', esc(devUser))} <b>?u=2002&start=ref_${esc(devUser)}</b>.</div>
    <input class="field" id="devin" inputmode="numeric" value="${esc(devUser)}">
    <div class="btns" style="margin-top:10px"><button class="btn" data-a="devNew">${$t('Случайный новый')}</button><button class="btn primary" data-a="devGo">${$t('Войти')}</button></div>`),
  devGo: () => { localStorage.setItem('devUser', $('#devin').value.trim()); location.search = ''; },
  devNew: () => { localStorage.setItem('devUser', String(1000 + Math.floor(Math.random() * 9e6))); location.search = ''; },
};

document.addEventListener('click', fx.pressFeedback, true);
Object.assign(H, p2.handlers);
Object.assign(H, gd.handlers);
Object.assign(H, itm.handlers);
Object.assign(H, sg.handlers);
Object.assign(H, pay.handlers);
Object.assign(H, bd.handlers);
Object.assign(H, road.handlers);
Object.assign(H, wf.handlers);

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.closest('[data-pv]')) return; // уезжающая страница листания (её видно, пока доезжает новая) не нажимается
  // нажали, пока страницы доезжают, — сразу на место (перерисовка не ждёт конца доезда); кнопка меню решает сама: страницы
  // подхватываются на ходу и едут к новой вкладке (H.tab, pvGo)
  if (!(el.dataset.a === 'tab' && el.matches('.nav button[data-t]'))) pvFinish();
  const fn = H[el.dataset.a];
  if (!fn) return;
  if (el.dataset.a !== 'sheetBg') ev.stopPropagation();
  if (el.classList.contains('is-busy')) return; // ещё ждёт ответа сервера — второй раз не нажимаем
  const res = fn(el.dataset, el, ev);
  // Действие ждёт сервер (через туннель это до секунды) — кнопка (только <button>, не карты) сразу показывает, что нажатие принято:
  // если ответа нет дольше 0,12 с, она мягко пульсирует, пока он не придёт. Быстрые действия не мигают.
  if (res && typeof res.then === 'function' && el.tagName === 'BUTTON') {
    const t = setTimeout(() => { if (el.isConnected) el.classList.add('is-busy'); }, 120);
    const done = () => { clearTimeout(t); el.classList.remove('is-busy'); };
    res.then(done, done);
  }
  Promise.resolve(res).catch((e) => { if (!e.shown) { console.error(e); toast($t('Что-то пошло не так'), true); } });
});

// ---------- горизонтальные ленты на компьютере ----------
// Ряд версов в коллекции, слоты команд (экран команды и Испытания) и строки вкладок пальцем листаются сами;
// мышью — колесом, перетаскиванием и стрелками по краям рядов в .hs-wrap (.hs-arr видны только при мыши, см. fx.css).
// ux-g-qcs — строка фраз и подсказок @ника над полем ввода чата гильдии (19.11.2026, хозяин игры: «сделай чтоб я мог листать
// с пк версии»; её пересобирает qlSync в guild.js — он и зовёт hsUpdate)
const HS_ROWS = ['vr-row', 'tm-slots', 'qt-slots', 'fu-row', 'fgs-row', 'pv-vr', 'fs-row', 'ux-g-qcs', 'sk-row']; // sk-row — полка нарядов в магазине (14.12.2026) // ряды со стрелками и памятью прокрутки (S.hsLeft)
const HS_ROW = HS_ROWS.map((k) => `.${k}`).join(', ');
const HS = `${HS_ROW}, .tabs`;
const hsKey = (el) => HS_ROWS.find((k) => el.classList?.contains(k));
const hsMax = (el) => el.scrollWidth - el.clientWidth;
const chevron = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const HS_ARROWS = `<button class="hs-arr l" data-a="hsArrow" data-dir="-1" aria-label="${$t('Листать влево')}">${chevron('M14.5 5.5 8 12l6.5 6.5')}</button>`
  + `<button class="hs-arr r" data-a="hsArrow" data-dir="1" aria-label="${$t('Листать вправо')}">${chevron('M9.5 5.5 16 12l-6.5 6.5')}</button>`;
function hsUpdate() {
  for (const el of document.querySelectorAll(HS_ROW)) {
    if (el.closest('[data-pv]')) continue; // спрятанная соседняя страница листания — её ряды не меряем
    const w = el.parentElement;
    if (!w?.classList.contains('hs-wrap')) continue;
    w.classList.toggle('can-l', el.scrollLeft > 2);
    w.classList.toggle('can-r', el.scrollLeft < hsMax(el) - 2);
  }
}
// ряды пересобираются при каждой отрисовке — возвращаем, где они были, и не даём выбранному (верс, слот) уехать за край
function hsRestore() {
  for (const row of document.querySelectorAll(HS_ROW)) {
    if (row.closest('[data-pv]')) continue;
    const left = S.hsLeft?.[hsKey(row)];
    if (left) row.scrollLeft = left;
    const on = row.querySelector(':scope > .on');
    if (on) {
      const r = on.getBoundingClientRect(), b = row.getBoundingClientRect();
      if (r.left < b.left) row.scrollLeft -= b.left - r.left + 14;
      else if (r.right > b.right) row.scrollLeft += r.right - b.right + 14;
    }
  }
  hsUpdate();
}
// ---------- Бездна (public/abyss.js, 03.12.2026): вместо Испытаний — 4 этажа по 3 зала, звёзды недели, приёмы главаря ----------
// Создаётся здесь, а не рядом с другими модулями: ей нужны значки и ряды слотов (HS_ARROWS), объявленные выше по файлу
const abyss = createAbyss({
  S, api, esc, fmt, pl, IC, ICON, avatarHtml, cardHtml, openSheet, closeSheet, render, toast, rewardToast, haptic,
  openBattle: (b, intro) => openBattle(b, intro), closeBattle: () => closeBattle(),
  hasSlots, mainSlot, slotName, buildFor, teamPowerOf, styleBeater, STYLE_MANY, VICON, BOSS_CROWN, ABL_CHEV, CHECK_SVG2, STEP_LOCK,
  HS_ARROWS, hsRestore, fmtLeft, now, rewardBadges, rewardSummary, resultHero, RWS, fx, tut,
  sfx: (...a) => snd.sfx(...a),
  // арены Бездны — заранее, когда открыт лист (после картинок шапки): в первом бою зала не мелькает размытый остров
  arenaWarm: () => setTimeout(() => ABYSS_STAGES.forEach(stageLoad), 900),
  // разбор 04.12.2026: «?» — окно над листом (лист ждёт под ним), авы друзей, «Лидеры» → «Бездна», Луна недели → её баннер
  keepSheet: (on) => sheetKeep(on), sheetBack: (then) => sheetBack(then), playerAva: (p) => playerAva(p),
  openLeaderboard: (k) => p2.openLeaderboard(k), whereBanner: (v) => H.whereBanner({ v }),
});
Object.assign(H, abyss.handlers);
// ---------- новогодний ивент «12 огней» (public/newyear.js, 14.12.2026): плитка на арене, окно, рулетка, рейд, ёлка гильдии, наряды ----------
ny = createNewYear({
  S, api, esc, fmt, pl, IC, RWS, ICON, cardHtml, avatarHtml, playerAva: (p) => playerAva(p), openSheet, closeSheet, render, toast, rewardToast, haptic,
  fmtLeft, now, rewardBadges, priceBtn, fx, SKINS, sfx: (...a) => snd.sfx(...a), stageLoad: (k) => stageLoad(k),
  openBattle: (b, intro) => openBattle(b, intro), closeBattle: () => closeBattle(), reopenCard: (id) => openCard(id),
  // «Огонь дня»: куда идти — сундук дня и бои на арене, звёзды — в Бездну; гильдии — во вкладку гильдии
  goTab: (t) => {
    if (t === 'abyss') { S.tab = 'arena'; render(); setTimeout(() => H.abyssOpen?.(), 250); return; }
    if (t === 'guild') { if (guildOn()) { S.tab = 'guild'; render(); } else toast($t('Гильдии откроются позже')); return; }
    S.tab = 'arena'; render();
  },
});
Object.assign(H, ny.handlers);
// ---------- наряды (public/skins.js, 14.12.2026): раздел магазина под Лавкой по макету 10.12, примерка, гардероб, ряд в карточке тянки ----------
skins = createSkins({
  S, api, esc, cardHtml, openSheet, toast, haptic, priceBtn, HS_ARROWS, ICON, reopenCard: (id) => openCard(id),
  render: (quiet) => render(quiet), badgeSync: () => dealBadgeSync(),
});
Object.assign(H, skins.handlers);
document.addEventListener('wheel', (e) => {
  if (e.ctrlKey) return;
  const el = e.target.closest?.(HS);
  if (!el || hsMax(el) <= 1) return;
  const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 32 : 1);
  if (!d || (d < 0 && el.scrollLeft <= 0) || (d > 0 && el.scrollLeft >= hsMax(el) - 1)) return; // дошли до края — крутим страницу
  e.preventDefault();
  el.scrollLeft += d;
  hsUpdate();
}, { passive: false });
const HSD = { el: null, x: 0, left: 0, moved: false, until: 0 };
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  const el = e.target.closest?.(HS);
  if (el && hsMax(el) > 1) Object.assign(HSD, { el, x: e.clientX, left: el.scrollLeft, moved: false });
});
document.addEventListener('pointermove', (e) => {
  if (!HSD.el) return;
  const dx = e.clientX - HSD.x;
  if (!HSD.moved && Math.abs(dx) < 5) return;
  HSD.moved = true;
  HSD.el.classList.add('hs-drag');
  HSD.el.scrollLeft = HSD.left - dx;
  hsUpdate();
});
const hsStop = () => {
  if (HSD.el) { HSD.el.classList.remove('hs-drag'); if (HSD.moved) HSD.until = Date.now() + 300; }
  HSD.el = null;
};
document.addEventListener('pointerup', hsStop);
document.addEventListener('pointercancel', hsStop);
// отпустили мышь после перетаскивания — это не нажатие на верс или вкладку
document.addEventListener('click', (ev) => { if (Date.now() < HSD.until && ev.target.closest?.(HS)) { ev.stopPropagation(); ev.preventDefault(); } }, true);

// ---------- листание вкладок ----------
// Свайп по странице влево/вправо — соседняя вкладка нижнего меню. 08.12.2026, хозяин игры прислал запись Clash Royale: «сделай
// чтобы у нас в боте были такие же плавные свайпы между экранами». Как там: страница едет за пальцем один в один, рядом — соседняя
// вкладка; отпустил дальше 22 % ширины или рывком — доезжает до соседней с замедлением (кривая — public/swipe.js), иначе
// возвращается; новый рывок можно начать посреди доезда; полоска меню едет вместе со страницей.
// Страницы вкладок собраны заранее (pvMake), когда палец не на экране: страница строится 40–75 мс при процессоре ×4 — на
// касании это был бы рывок. С 08.12.2026 («а можно плавнее сделать?») — все вкладки меню, а не только соседние: листают
// подряд и рывками цепочкой — следующая уже готова (порядок и когда начинать — prebuildOrder и buildWait в swipe.js).
// 10.12.2026, хозяин игры попробовал на iPhone: «плавности нет и скорости отклика, как будто какая то задержка». Замер с его
// телефона (hq/tools/perf/swipe-probe.js): первый кадр после начала свайпа — 0,25–0,35 с (на стенде при ×4 — 0,04–0,1 с);
// палец он отпускал раньше, чем страница сдвигалась на экране. Причины две. Спрятанная страница не была нарисована
// (content-visibility: hidden): показ — её стили, раскладка и отрисовка в кадре касания, а движок iPhone рисует на главном
// потоке. И страницы не успевали собраться: он листал через секунды после входа, а сборка ждала 1,2–1,5 с тишины.
// Теперь собранная страница лежит в .pages под #content нарисованной и невидимой ([data-pv]: opacity 0 — style.css): показ —
// сдвиг и непрозрачность готового слоя, главному потоку рисовать нечего; её вечные анимации на паузе (pvFreeze), ролики и
// петли стоят (fx.pageOff — наблюдатели видимости считают её «на экране»). Собирается всё сразу после входа в игру (под
// уходящей заставкой) и после листания, пока чего-то не хватает. Так на iPhone; на Android (pvLive, liveCount в swipe.js) нарисованы две
// ближние и только на быстрых телефонах, остальные спят по-старому (.pv-hide) и рисуются при показе, как до 10.12.
// Переход не собирает экран заново: соседняя страница становится #content (pvCommit) — без входа страницы, «нарезки кадра»
// и повторных анимаций появления; прежняя остаётся спрятанной. Данные сверяются после доезда тихой перерисовкой
// (render(false, true): разметка та же — экран не трогается; отстали одни тексты, например «через N мин», — они меняются
// на месте, pvPatch).
// Только касание; обработчики пассивные — вертикальная прокрутка не тормозит; после касания они висят и на самом элементе под
// пальцем (если его уберут посреди жеста, касание до document уже не всплывёт). Не срабатывает: в лентах с прокруткой вбок
// (версы, вкладки), на картах, которые перетаскиваются (touch-action: none), в полях ввода и при открытой клавиатуре, у самых
// краёв экрана (там системный жест «назад»), в бою, при открытом окне, под сценой, на экране подписки и во время обучения (его
// шаги ждут нажатия на подсвеченное). Окно, бой или сцена появились, пока палец ведёт, или лёг второй палец — страница
// возвращается на место. Пока палец ведёт и страницы доезжают, render() ждёт (PV.queued); нажатие на меню, окно и бой —
// страницы сразу на место (pvFinish). При «меньше движения» — как раньше: страница за пальцем не едет, отпустил — вкладка
// сменилась.
const SW = { on: false, x: 0, y: 0, x0: 0, t: 0, t0: 0, dir: '', noLeft: false, base: 0, pts: [], prev: null, next: null, ti: 0, tgt: null, ev: null };
const swipeBlocked = (target) => {
  for (let el = target; el && el.id !== 'content' && !el.classList.contains('pages'); el = el.parentElement) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
    const cs = getComputedStyle(el);
    if (cs.touchAction === 'none') return true;
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) return true;
  }
  return false;
};
const pvBusy = () => ({ battle: !!S.battle, openingPack: !!S.openingPack, tutorial: tut.isActive(), sheet: !!$('#overlay .sheet'), gate: !!$('#chan-gate'), scene: fx.sceneOn() });
const pvOn = () => !fx.reduced && typeof Element.prototype.animate === 'function';
const pvOrder = () => navTabs().map(([k]) => k);
// Время касания — когда палец был там, а не когда до обработчика дошла очередь: после долгой задачи касания приходят пачкой, и
// скорость рывка по времени обработки выходила бы любой. Движок со странным timeStamp (не от начала страницы) — время обработки
const evT = (e) => { const n = performance.now(), t = e.timeStamp; return t > 0 && Math.abs(n - t) < 5000 ? t : n; };
// Страница вкладки t без последствий: загрузки, «прочитано», карусели и прыжки меток ждут, пока её откроют (S.pv в page())
function pvHtml(t) {
  const was = S.tab;
  S.tab = t; S.pv = true;
  try { return page(); } finally { S.tab = was; S.pv = false; }
}
// у спрятанной страницы id сняты (data-pvid): $('#g-msgs') и другие поиски по id находят только то, что на экране
function pvIds(root, off) {
  if (off) for (const x of root.querySelectorAll('[id]')) { x.dataset.pvid = x.id; x.removeAttribute('id'); }
  else for (const x of root.querySelectorAll('[data-pvid]')) { x.id = x.dataset.pvid; x.removeAttribute('data-pvid'); }
}
// вечные анимации страницы, которой не видно, стоят (как под окном, fx.pauseUnder); оживают, когда она стала главной
function pvFreeze(el) {
  const list = el._pvAnims || (el._pvAnims = []);
  for (const a of el.getAnimations({ subtree: true })) if (a.playState === 'running' && a.effect?.getTiming().iterations === Infinity) { a.pause(); list.push(a); }
}
// Спящей странице (.pv-hide: content-visibility: hidden) анимации стилей на паузе нельзя: у анимации на паузе с неразрешённым
// началом Chrome пересчитывает стили каждый кадр — профиль со спящей лавкой (её лампы вывески) в покое тратил 450–730 мс
// в секунду при ×4 CPU вместо 5–15 (перекрёстная проверка 08.12.2026). Поэтому у спящей (deep) вечные снимаются (их место
// запомнено) и возвращаются при показе. У страницы, спрятанной нарисованной ([data-pv] без .pv-hide, с 10.12.2026), вечные
// просто стоят на паузе (pvFreeze): её кадры идут, начало у паузы разрешается, и приезжает она ровно такой, какой уехала.
// Конечные (появление) снимаются насовсем у любой — страница сразу в конечном виде
const CSSAnim = typeof CSSAnimation === 'undefined' ? null : CSSAnimation;
function pvStow(el, deep) {
  if (deep) for (const a of el._pvAnims || []) if (a.playState === 'paused') { a._pvT = a.currentTime; a.cancel(); }
  for (const a of el.getAnimations({ subtree: true })) {
    const tm = a.effect?.getTiming();
    if (CSSAnim && a instanceof CSSAnim && tm && tm.iterations !== Infinity && !/forwards|both/.test(tm.fill)) a.cancel();
  }
}
// Анимацию стилей оживляем, только если стили всё ещё назначают её элементу и у неё нет двойника: пока страница лежала
// спрятанной, стили могли её снять (убрали класс, включили «лёгкие эффекты») или начать заново (#app был display: none).
// Оживлённая после этого — «ничья»: идёт вечно, поверх двойника, а когда элемент уберут — и без него (fx.js, animResume)
function pvUnstow(el) {
  const list = (el._pvAnims || []).filter((a) => a.playState === 'idle' && a._pvT != null && a.effect?.target?.isConnected);
  if (!list.length) return;
  let live = null;
  for (const a of list) {
    if (CSSAnim && a instanceof CSSAnim) {
      const t = a.effect.target, ps = a.effect.pseudoElement || null;
      let names = [];
      try { names = getComputedStyle(t, ps).animationName.split(',').map((x) => x.trim()); } catch {}
      live ||= el.getAnimations({ subtree: true });
      const twin = live.some((b) => b !== a && b instanceof CSSAnim && b.animationName === a.animationName && b.effect?.target === t && (b.effect.pseudoElement || null) === ps);
      if (twin || !names.includes(a.animationName)) { a._pvT = null; continue; }
    }
    a.pause(); a.currentTime = a._pvT; a._pvT = null;
  }
}
function pvThaw(el) {
  pvUnstow(el);
  const list = el._pvAnims || [];
  el._pvAnims = null;
  fx.resumeAnims(list); // только те, что ещё стоят и чей элемент на странице (animResume в fx.js)
  if (list.length) fx.settleSoon(); // ожившие могли встать на процессор, пока страница ехала — fx.js перезапустит украшения
}
// Спрятать страницу: она остаётся нарисованной на своём месте невидимой (style.css, [data-pvh]: opacity 0, нажатия сквозь
// неё), вечные анимации — на паузу, ролики и петли стоят (fx.pageOff). Уже спрятанной (el._pvOff) — только убрать сдвиг и
// непрозрачность листания. Две отметки: data-pv — «страница не главная» (её ставит и снимает переход, pvCommit; по ней
// код отличает главную), data-pvh — «спрятана в покое» (по ней стили; ставится здесь, снимается у приехавшей в pvSnapEnd —
// когда страницы уже стоят: пока идёт доезд, стили страниц не меняются вовсе)
function pvHide(el) {
  if (!el.isConnected) return;
  if (!el._pvOff) { el._pvOff = true; pvFreeze(el); pvStow(el, false); fx.pageOff(el); }
  if (!el.hasAttribute('data-pvh')) el.setAttribute('data-pvh', '');
  el.style.transform = el.style.willChange = el.style.opacity = '';
  // Курсор остался в поле этой страницы (чат гильдии) — снять: спрятанная страница нарисована, и поле на ней держало бы
  // курсор и клавиатуру, а листание с курсором в поле не начинается (canStart, typing) — стояло бы на всех вкладках. До
  // 10.12.2026 спрятанная была visibility: hidden, и курсор снимал сам браузер
  const a = document.activeElement;
  if (a && a !== document.body && el.contains(a)) a.blur?.();
  // Памяти мало (pvLive) — этой странице спать, и сразу: pvIdle ждёт, пока открыто окно или идёт бой, а нарисованная
  // страница под окном — это её растр в памяти видеочипа (15.11.2026, Android: карточка поверх «Круток» рисовалась кусками)
  if (!el.classList.contains('pv-hide')) {
    const want = prebuildOrder(pvOrder(), S.tab, PV.side, PV_CV), i = want.indexOf(el.dataset.pv);
    if (i < 0 || i >= pvLive(want.length)) { pvStow(el, true); el.classList.add('pv-hide'); }
  }
}
// Спрятанная страница спит (deep, .pv-hide) или нарисована. Уложить — дёшево; разбудить — её стили, раскладка и отрисовка
// (ответ true: сделана дорогая работа — следующую отдельной задачей)
function pvDepth(p, deep) {
  const el = p.el;
  if (!p.warm || !el.isConnected || deep === el.classList.contains('pv-hide')) return false;
  if (deep) { pvStow(el, true); el.classList.add('pv-hide'); return false; }
  el.classList.remove('pv-hide');
  pvUnstow(el); // вечные — снова на паузе на своих местах: страница нарисована такой, какой уехала
  return true;
}
function pvDrop() {
  clearTimeout(PV.timer); PV.timer = 0;
  for (const p of PV.pages.values()) if (p.el.id !== 'content') p.el.remove();
  PV.pages.clear();
}
// Собрать экран, не теряя страниц, собранных заранее (08.12.2026, хозяин игры: «а можно плавнее сделать?»): верх, #content и
// меню — из новой разметки, а .pages со спрятанными страницами остаётся на месте. Раньше сборка экрана (нажатие на вкладку,
// тихая перерисовка с новыми данными) выбрасывала их все: пару секунд после неё свайп собирал страницу под пальцем, потом все
// вкладки собирались заново. Данные могли измениться — разметка сверится в свободное время (pvSoon в конце render: та же —
// страница остаётся как есть). Прежняя страница при переходе на другую вкладку становится спрятанной страницей своей
// вкладки — как при листании (pvCommit). html — разметка всего экрана (appHtml), prevTab — вкладка, с которой ушли (иначе
// null), oldHtml — разметка прежней страницы. false — беречь нечего (первая сборка, обучение, «меньше движения»): render
// собирает экран целиком
// same — та же вкладка и без входа страницы (тихая перерисовка, ответ сервера, нажатие на странице): #content остаётся
// тем же элементом, меняется только его содержимое (13.12.2026, хозяин игры с основного: «друзья профиль лидеры не
// прокручиваются вверх только вниз»). Прокручиваемая страница не пересоздаётся — на iPhone у неё своя прокрутка движка:
// палец и инерция продолжают её, место не надо восстанавливать (раньше — scrollTop новой странице по S.scroll)
function pvKeep(app, html, prevTab, oldHtml, same = false) {
  const pages = app.querySelector(':scope > .pages'), cur = pages?.querySelector(':scope > #content');
  const own = PV.pages.get(S.tab);
  if (own) { own.el.remove(); PV.pages.delete(S.tab); } // спрятанная страница новой вкладки — её место займёт #content
  if (!pages || !cur || !pvOn() || tut.isActive()) { pvDrop(); return false; }
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const np = [...tpl.content.children].find((x) => x.classList.contains('pages')), nc = np?.querySelector(':scope > #content'); // :scope у заготовки (DocumentFragment) ничего не находит
  if (!nc) { pvDrop(); return false; }
  for (const n of [...app.childNodes]) if (n !== pages) n.remove();
  const nodes = [...tpl.content.childNodes], at = nodes.indexOf(np);
  pages.before(...nodes.slice(0, at));
  pages.after(...nodes.slice(at + 1));
  // прежняя страница — спрятанной своей вкладки, если её и так держали бы собранной (без content-visibility — одна соседняя:
  // спрятанная там всё равно в каждом пересчёте стилей)
  if (prevTab && prevTab !== S.tab && !PV.pages.has(prevTab) && prebuildOrder(pvOrder(), S.tab, PV.side, PV_CV).includes(prevTab)) {
    cur.removeAttribute('id');
    pvIds(cur, true);
    cur.classList.remove('enter', 'dir-r', 'dir-l');
    cur.dataset.pv = prevTab; // data-pv — отметка «страница не главная» (style.css; почему не класс — pvCommit)
    cur.setAttribute('aria-hidden', 'true');
    if (prevTab === 'gacha') clearInterval(S.bhTimer); // карусель героев баннера — только на виду (как в pvCommit)
    // украшения карт коллекции (.live) — снять до pvHide, как в pvStart: иначе pvStow запомнит их идущими, render следом снимет
    // .live (стили их уберут), а после листания назад pvUnstow оживит уже «ничьи» — идут вечно, поверх новых и без элемента
    if (prevTab === 'collection') { clearTimeout(liveT); liveT = 0; liveOff(); }
    pvHide(cur);
    PV.pages.set(prevTab, { el: cur, html: oldHtml, warm: true, fresh: false, t: prevTab });
    pages.prepend(nc);
  } else if (same && !prevTab) {
    cur.className = nc.className; // классы — как у новой (вход страницы, колонка чата гильдии — их ставят заново после сборки)
    cur.replaceChildren(...nc.childNodes);
  } else cur.replaceWith(nc);
  if (!PV_CV) { // без content-visibility спрятанная страница — в каждом пересчёте стилей: всё, кроме той одной соседней, — прочь сразу
    const want = prebuildOrder(pvOrder(), S.tab, PV.side, false);
    for (const [t, p] of PV.pages) if (!want.includes(t) && p.el.id !== 'content') { p.el.remove(); PV.pages.delete(t); }
  }
  return true;
}
// Отстали только тексты (таймеры «через N мин», числа) — поменять их на месте, без новой сборки: новая сборка заново запускает
// анимации появления (профиль, вывеска лавки, герои баннера), а после листания это мигание на только что приехавшей странице.
// was — разметка, из которой собрана root, now — новая. Сравниваются две чистые разметки: где у них разные только тексты,
// тот же текстовый узел на странице должен быть на том же месте и с прежним текстом (код страницы мог что-то дописать после
// сборки — в конец списка детей можно, на место — нет; то, что в обеих разметках одинаково, — не смотрим: заголовки, разбитые
// на слова входом страницы, и т. п.). Что-то не сошлось — false: соберёт render, как раньше.
function pvPatch(root, was, now) {
  if (was === now) return true;
  if (!root || !was || !now) return false;
  const a = document.createElement('template'), b = document.createElement('template');
  a.innerHTML = was; b.innerHTML = now;
  const edits = [];
  const sameEl = (x, y) => {
    if (x.tagName !== y.tagName || x.attributes.length !== y.attributes.length) return false;
    for (const at of x.attributes) { const v = y.getAttribute(at.name); if (v === null || v.replace(DRIFT_T, '') !== at.value.replace(DRIFT_T, '')) return false; }
    return true;
  };
  const walk = (A, B, L) => {
    const an = A.childNodes, bn = B.childNodes, ln = L.childNodes;
    if (an.length !== bn.length || ln.length < an.length) return false;
    for (let i = 0; i < an.length; i++) {
      const x = an[i], y = bn[i], z = ln[i];
      if (x.nodeType !== y.nodeType || z.nodeType !== x.nodeType || (x.nodeType === 1 && z.tagName !== x.tagName)) return false;
      if (x.isEqualNode(y)) continue;
      if (x.nodeType === 3) {
        if (x.data !== y.data) { if (z.data !== x.data) return false; edits.push([z, y.data]); }
      } else if (x.nodeType === 1) {
        if (!sameEl(x, y) || z.tagName !== x.tagName || !walk(x, y, z)) return false;
      }
    }
    return true;
  };
  if (!walk(a.content, b.content, root)) return false;
  for (const [n, t] of edits) n.data = t;
  return true;
}
// Карусель героев баннера — сразу на местах, как их ставит bannerRot (до первого кадра: без переходов); без этого герои
// стояли стопкой и разъезжались уже после перехода. В разметку места не пишем — тихая перерисовка сверяет разметку
function pvRot(el) {
  const rot = el.querySelector('.bh-rot');
  if (!rot) return;
  const n = rot.children.length, at = (i) => ((((i - (S.bhOff || 0)) % n) + n) % n);
  [...rot.children].forEach((c, i) => { c.dataset.p = at(i) < 2 ? at(i) : 'w'; });
  el.querySelectorAll('.bh-dots i').forEach((d, i) => d.classList.toggle('on', at(i) < 2));
}
// Собрать страницу вкладки t (или оставить прежнюю, если разметка та же, — отстали одни тексты: поменять на месте). Она
// вставляется под главную спрятанной ([data-pv]) и сразу рисуется: браузер считает её стили, раскладку и растр в свободное
// время; через кадр (pvWarm) — прокрутка на место, анимации на паузу. deep — странице спать (.pv-hide: памяти мало, pvLive):
// пока собирается, она без отрисовки (.pv-cold)
function pvMake(t, deep = false) {
  const cur = $('#content');
  if (!cur || !S.me) return null;
  const html = pvHtml(t), had = PV.pages.get(t);
  if (had && had.el.isConnected && pvPatch(had.el, had.html, html)) { had.html = html; had.fresh = true; return had; }
  // Собранная раньше страница отстала от данных — собирается заново в том же элементе, на своём месте в стопке (13.12.2026,
  // хозяин игры с основного: «друзья профиль лидеры не прокручиваются вверх только вниз»). Раньше её вынимали и клали новую
  // в конец стопки — замер с его iPhone: пока он листал «Профиль», соседняя «Гильдия» так пересобиралась (её место в стопке
  // сменилось), и после этого прокрутка главной страницы была 0 — три рывка вниз подряд, без касаний между ними, и каждый
  // начинался с самого верха. Версия по замеру, не по исходнику движка: смена состава стопки перестраивает слои страниц, и
  // iPhone теряет прокрутку главной; содержимое одной спрятанной страницы меняется внутри её слоя. Новый элемент — только
  // если прежнего нет на странице
  if (had && had.el.isConnected && had.el.id !== 'content' && !PV.moving.some((m) => m.el === had.el)) {
    const el = had.el;
    el._pvAnims = null; // её вечные анимации ушли вместе с прежним содержимым; новые остановит pvWarm
    el.innerHTML = html;
    pvIds(el, true);
    pvRot(el);
    el.classList.toggle('ux-g-chatc', !!el.querySelector(':scope > .ux-g-chat'));
    const p = { el, html, warm: false, fresh: true, t, deep };
    PV.pages.set(t, p);
    setTimeout(() => { if (PV.pages.get(t) === p) { p.fresh = false; if (!PV.timer && !PV.drag && !PV.snap) PV.timer = setTimeout(pvIdle, 0); } }, 2500);
    return p;
  }
  if (had) had.el.remove();
  const el = document.createElement('div');
  el.className = `content pv-warm${deep ? ' pv-cold' : ''}`;
  el.dataset.pv = t;
  el.setAttribute('data-pvh', '');
  el.setAttribute('aria-hidden', 'true'); // inert не ставим: у Chrome это пересчёт стилей всей страницы при переходе (~100 мс при ×4)
  el.innerHTML = html;
  pvIds(el, true);
  pvRot(el);
  if (el.querySelector(':scope > .ux-g-chat')) el.classList.add('ux-g-chatc'); // чат гильдии — колонка во всю высоту (guild.js afterRender)
  cur.parentNode.append(el);
  const p = { el, html, warm: false, fresh: true, t, deep };
  PV.pages.set(t, p);
  // сборка могла запросить данные (место в лидерах, ссылка для друзей) — их ответ меняет S, но не экран: сверить ещё раз
  setTimeout(() => { if (PV.pages.get(t) === p) { p.fresh = false; if (!PV.timer && !PV.drag && !PV.snap) PV.timer = setTimeout(pvIdle, 0); } }, 2500);
  return p;
}
function pvWarm(p) {
  if (p.warm || !p.el.isConnected) return;
  p.warm = true;
  const el = p.el;
  el.scrollTop = S.scroll[p.t] || 0;
  for (const row of el.querySelectorAll(HS_ROW)) { const left = S.hsLeft?.[hsKey(row)]; if (left) row.scrollLeft = left; }
  const msgs = el.querySelector('.ux-g-msgs');
  if (msgs) msgs.scrollTop = msgs.scrollHeight; // лента чата — с низа, как её ставит guild.js
  el._pvOff = true;
  pvFreeze(el); pvStow(el, false); fx.pageOff(el);
  el.classList.remove('pv-warm', 'pv-cold');
  if (p.deep) { pvStow(el, true); el.classList.add('pv-hide'); } // памяти мало — эта спит (pvLive)
}
// Собирать заранее: чего не хватает — как можно раньше (сразу после входа в игру и после листания), по одной за задачу и не
// пока палец на экране (buildWait); сверять собранное с данными — когда экран успокоился
// content-visibility есть (Chrome 85+, iOS 18+) — спящая страница почти ничего не стоит; нет — см. prebuildOrder
const PV_CV = !!window.CSS?.supports?.('content-visibility', 'hidden');
const PV_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const PV_TOUCH = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
// Сколько ближних страниц держать нарисованными (liveCount в swipe.js). ?pvlive=N — для стенда: как на телефоне, где
// памяти меньше
const PV_LIVE_ASK = Number(new URLSearchParams(location.search).get('pvlive') ?? NaN);
const pvLive = (n) => (PV_LIVE_ASK >= 0 ? Math.min(n, PV_LIVE_ASK) : liveCount({ cv: PV_CV, ios: PV_IOS, touch: PV_TOUCH, mem: navigator.deviceMemory || 0, n }));
function pvSoon(delay = 1200) {
  clearTimeout(PV.timer); PV.timer = 0;
  for (const p of PV.pages.values()) p.fresh = false; // данные могли измениться — разметка сверится
  if (pvOn()) PV.timer = setTimeout(pvIdle, delay);
}
// Данных соседней вкладки ещё нет (магазин, гильдия) — тихо запросить; придут — соседняя соберётся заново. Иначе листание
// привозило заготовку, а следом страница собиралась заново, с анимациями появления. Не вышло — следующая попытка не раньше чем
// через минуту
function pvData(t) {
  // данные пришли — заново сверить только эту страницу (pvSoon пометил бы все: каждую — собирать разметку заново)
  const again = () => { const p = PV.pages.get(t); if (p) p.fresh = false; if (pvOn() && !PV.timer) PV.timer = setTimeout(pvIdle, 0); };
  const ask = (k, go) => { if (Date.now() - (PV.ask[k] || 0) < 60000) return; PV.ask[k] = Date.now(); go().then(again, () => {}); };
  if (t === 'shop' && !S.shop) ask('shop', () => api('shop', {}, { silent: true }).then((r) => { if (r && !S.shop) S.shop = r; }));
  if (t === 'guild' && !S.guild) ask('guild', () => gd.prefetch());
}
function pvIdle() {
  PV.timer = 0;
  if (!S.me || !$('#content')) return;
  const b = pvBusy();
  if (b.tutorial && PV.pages.size) pvDrop(); // обучение ищет подсвеченное по всему документу — спрятанных страниц в это время нет
  if (PV.drag || PV.snap || PV.moving.length) { PV.timer = setTimeout(pvIdle, 200); return; } // листают (или палец подхватил страницы посреди доезда и ещё не повёл) — сразу после доезда: страницу под пальцем не усыплять
  if (document.hidden || b.battle || b.openingPack || b.tutorial || b.sheet || b.scene || DRAG.on) { PV.timer = setTimeout(pvIdle, 2000); return; } // DRAG — карту команды перетаскивают
  const order = pvOrder(), since = performance.now() - PV.touchAt;
  const want = prebuildOrder(order, S.tab, PV.side, PV_CV); // с content-visibility — все вкладки, ближние первыми
  const live = pvLive(want.length); // столько ближних нарисованы под главной, остальные спят
  const next = (ms) => { PV.timer = setTimeout(pvIdle, ms); };
  // 1) срочное, ближние первыми: чего нет — собрать; что должно быть нарисовано, а спит — разбудить. По одной за задачу
  for (let i = 0; i < want.length; i++) {
    const t = want[i], deep = i >= live, p = PV.pages.get(t);
    if (p?.el.isConnected) {
      if (!p.warm || deep === p.el.classList.contains('pv-hide')) continue;
      if (deep) { pvDepth(p, true); continue; }
      const wait = buildWait({ since, down: PV.down });
      if (wait) { next(wait); return; }
      pvDepth(p, false);
      next(BUILD_GAP);
      return;
    }
    const wait = buildWait({ since, down: PV.down }); // палец на экране или только что отпустил — позже
    if (wait) { next(wait); return; }
    pvData(t);
    const np = pvMake(t, deep);
    if (np && !np.warm) requestAnimationFrame(() => requestAnimationFrame(() => pvWarm(np)));
    next(BUILD_GAP); // следующая — отдельной задачей
    return;
  }
  // 2) не срочное: собранное могло отстать от данных — сверить разметку (та же — страница остаётся как есть)
  for (let i = 0; i < want.length; i++) {
    const t = want[i], p = PV.pages.get(t);
    if (!p || p.fresh) continue;
    const wait = buildWait({ since, down: PV.down, far: true });
    if (wait) { next(wait); return; }
    pvData(t);
    const np = pvMake(t, i >= live);
    if (np && !np.warm) requestAnimationFrame(() => requestAnimationFrame(() => pvWarm(np)));
    next(250);
    return;
  }
  for (const [t, p] of PV.pages) if (!want.includes(t) && p.el.id !== 'content') { p.el.remove(); PV.pages.delete(t); } // лишние (вкладку убрали; без content-visibility — не та сторона) — прочь
  // на спрятанной нарисованной странице что-то могло завестись уже после паузы (догрузились данные, код страницы дописал своё)
  for (const p of PV.pages.values()) if (p.warm && p.el._pvOff && !p.el.classList.contains('pv-hide')) pvFreeze(p.el);
}
// Палец повёл вбок: соседняя с той стороны, куда ведёт, показывается рядом (вторая — если палец повернёт обратно, pvSide:
// показ страницы — её отрисовка в этом кадре, две сразу — вдвое дольше). Не собранная ещё (листают сразу после входа) —
// собирается сейчас
function pvSide(k) {
  const t = k < 0 ? SW.prev : SW.next;
  if (!t || (k > 0 && SW.noLeft) || PV.moving.some((m) => m.k === k)) return;
  let p = PV.pages.get(t);
  if (!p || !p.el.isConnected) p = pvMake(t);
  if (!p) return;
  pvWarm(p);
  const el = p.el;
  if (el.classList.contains('pv-hide')) el.classList.remove('pv-hide'); // спала (памяти мало) — рисуется сейчас, как до 10.12.2026; у нарисованной класс не трогаем (pvCommit — почему)
  // нарисованной странице — только сдвиг и непрозрачность: их ведёт видеочип, главному потоку рисовать нечего
  el.style.willChange = 'transform, opacity';
  el.style.transform = `translateX(${(PV.off + k * PV.w).toFixed(1)}px)`;
  el.style.opacity = '1';
  PV.moving.push({ el, k });
}
function pvStart(dir) {
  const cur = $('#content');
  PV.drag = true;
  clearTimeout(PV.timer); PV.timer = 0;
  fx.setSwiping(true); // карта под пальцем не наклоняется: палец ведёт страницу (fx.tilt)
  // украшения ведомой страницы стоят, пока она едет (замер 08.12.2026, ×4 CPU: после отпускания кадры доезда пересчитывали
  // ~530 элементов уезжающей лавки — её вечные анимации); оживают, когда страница встала (pvThaw: pvAfter или pvSnapEnd)
  pvFreeze(cur);
  if (S.tab === 'collection') { clearTimeout(liveT); liveT = 0; liveOff(); } // украшения карт коллекции — только у стоящей страницы (albumLive)
  const was = PV.moving;
  PV.moving = [{ el: cur, k: 0 }];
  // подхват посреди доезда: видные сейчас соседние остаются (их место — от текущей), третья прячется
  for (const m of was) if (m.el !== cur && Math.abs(m.k) === 1 && m.el.isConnected) PV.moving.push(m); else if (m.el !== cur) pvHide(m.el);
  for (const p of PV.pages.values()) if (p.el !== cur && !PV.moving.some((m) => m.el === p.el)) pvHide(p.el);
  pvSide(dir);
  cur.style.willChange = 'transform';
  const nav = $('#app > .nav');
  if (nav && (nav.classList.contains('moved') || nav.classList.contains('ready'))) nav.classList.remove('moved', 'ready'); // полоска меню дальше за пальцем — её въезд (navSlide) не должен спорить с transform
  PV.ind = nav?.querySelector('.nav-ind') || null;
  if (PV.ind) PV.ind.style.willChange = 'transform';
  PV.ti = SW.ti; PV.tn = pvOrder().length;
  pvPlace(PV.off);
}
// полоска меню — не дальше крайних вкладок (упор у края: страница тянется, полоска стоит, иначе она вылезает за экран и двигает его вбок)
const pvIndX = (off) => Math.max(0, Math.min(PV.tn - 1, PV.ti - off / PV.w)) * 100;
function pvPlace(off) {
  PV.off = off;
  const w = PV.w;
  for (const { el, k } of PV.moving) el.style.transform = `translateX(${(off + k * w).toFixed(1)}px)`;
  if (PV.ind) PV.ind.style.transform = `translateX(${pvIndX(off).toFixed(2)}%)`;
}
// Доезд: одна анимация transform на страницу (и на полоску меню) от того места, где она сейчас, до своего; конечное место
// стоит в стиле заранее — когда анимация кончится, ничего не прыгнет
function pvSnap() {
  const from = PV.off, w = PV.w, anims = [];
  const go = (el, a, b) => { el.style.transform = `translateX(${b})`; anims.push(el.animate([{ transform: `translateX(${a})` }, { transform: `translateX(${b})` }], { duration: SNAP_MS, easing: SNAP_EASE })); };
  for (const { el, k } of PV.moving) go(el, `${(from + k * w).toFixed(1)}px`, `${k * w}px`);
  const i0 = PV.indFrom ?? pvIndX(from); // нажатие на вкладку (pvGo) — полоска едет от прежней вкладки
  PV.indFrom = null;
  if (PV.ind) go(PV.ind, `${i0.toFixed(2)}%`, `${PV.ti * 100}%`);
  PV.off = 0;
  if (!anims.length) { pvSnapEnd(false); return; }
  const snap = PV.snap = { anims };
  anims[0].finished.then(() => { if (PV.snap === snap) pvSnapEnd(false); }, () => {});
}
// Палец лёг посреди доезда — страницы встают там, где сейчас, листание продолжается отсюда
function pvCatch() {
  const s = PV.snap;
  if (!s) return;
  PV.snap = null;
  for (const a of s.anims) {
    const el = a.effect?.target;
    if (el) el.style.transform = `translateX(${txOf(getComputedStyle(el).transform).toFixed(1)}px)`;
  }
  const cur = PV.moving.find((m) => m.k === 0);
  PV.off = cur ? txOf(cur.el.style.transform) : 0;
  for (const a of s.anims) a.cancel();
}
// Страницы на месте. jump — не дожидаясь конца доезда (нажали на меню, открылось окно или бой)
function pvSnapEnd(jump) {
  const s = PV.snap;
  PV.snap = null;
  if (s) for (const a of s.anims) a.cancel(); // конечное место уже в стиле
  PV.off = 0;
  for (const { el, k } of PV.moving) {
    if (k) { pvHide(el); continue; }
    if (el.hasAttribute('data-pvh')) el.removeAttribute('data-pvh'); // приехавшая: теперь видна по стилям и принимает нажатия
    el.style.transform = el.style.willChange = el.style.opacity = '';
  }
  PV.moving = [];
  const committed = PV.commit;
  if (committed) { const navEl = $('#app > .nav'); if (navEl) { navEl.style.setProperty('--to', PV.ti); navEl.style.setProperty('--from', PV.ti); } } // место полоски в стилях — под новую вкладку (отложено из pvCommit)
  if (PV.ind) { PV.ind.style.transform = PV.ind.style.willChange = ''; PV.ind = null; }
  fx.setSwiping(false);
  PV.commit = false;
  // вернулись на прежнюю вкладку — её украшения снова живые (на коллекции — и украшения карт, albumLive)
  const settle = () => { if (committed) pvAfter(); else { const c = $('#content'); if (c) pvThaw(c); if (S.tab === 'collection') albumLive(); } };
  // Отложенная перерисовка. Данные могли устареть, пока соседняя страница ждала: тихая перерисовка — экран собирается, только
  // если разметка другая; отстали одни тексты — меняются на месте (PV.adopted, pvPatch)
  const flush = () => {
    const q = PV.queued;
    PV.queued = null;
    if (PV.drag || PV.snap) { if (committed || q) PV.queued = { soft: !committed && !!q?.soft, quiet: committed || (q ? q.quiet : true) }; return; } // новый рывок — после его доезда
    if (!committed && !q) { pvSoon(600); return; }
    // Страница приехала листанием — отложенная перерисовка тихая, даже если просили обычную: её просили для экрана, с которого
    // ушли (ответ сервера пришёл посреди свайпа), а обычная собрала бы только что приехавшую страницу заново — с миганием и
    // повтором её анимаций (замер 09.12.2026, WebKit: «нажал на вкладку — и сразу свайп»: сборка через ~0,4 с после доезда).
    // Изменилось что-то и на этой странице — тихая увидит это по разметке
    if (committed) render(false, true); else render(q.soft, q.quiet);
  };
  if (jump) { settle(); setTimeout(flush, 0); return; } // вызвавший сейчас сам собирает экран (нажатие на меню) или открывает окно
  // дальше — отдельными задачами: страница уже стоит, а палец может начать новый рывок (одна длинная задача его задержала бы)
  setTimeout(() => { settle(); setTimeout(flush, 0); }, 0);
}
// Соседняя страница t стала главной: #content — она, прежняя — соседняя; меню, кошелёк и подпись экрана — под t
function pvCommit(to, tap = false) {
  const t = to > 0 ? SW.next : SW.prev, from = S.tab, p = PV.pages.get(t), cur = $('#content');
  if (!t || !p || !cur || !p.el.isConnected || !pvOrder().includes(t)) return false; // вкладку убрали, пока вели (гильдии закрыли)
  S.scroll[from] = cur.scrollTop;
  // Отметка «не главная» — атрибут data-pv, а не класс (10.12.2026): в стилях игры есть правила по самому атрибуту class
  // (.tabs[class="tabs"] button, span:not([class])), и из-за них любая смена класса у страницы — пересчёт стилей всех её
  // кнопок и подписей: 200–350 элементов у каждой из двух страниц, 30–40 мс при ×4 прямо в момент отпускания пальца (трасса
  // стенда). Смена data-pv пересчитывает только саму страницу
  // Стили страниц в этот момент не меняются совсем: data-pv в стилях нет (прячет data-pvh — его поставит pvHide, когда
  // страницы встанут). Раньше здесь менялся слой страниц (z-index: главная auto ↔ спрятанная −1), а движок iPhone на смену
  // слоя перерисовывает страницу целиком со всем вложенным: по замеру с телефона хозяина игры (155 переходов) после
  // отпускания ~94 мс не было ни одного кадра, страница за это время проезжала ~200 px; если палец возвращал страницу
  // (вкладка та же, слои те же) — простоя не было. Проверка на движке WebKit (hq/tools/perf/swipe-v3/wk-lab.mjs): смена
  // z-index у страницы — кадр 125–155 мс вместо 30; с постоянным z-index: 0 сдвиг, непрозрачность и will-change бесплатны
  cur.removeAttribute('id');
  pvIds(cur, true);
  cur.dataset.pv = from;
  if (cur.classList.contains('enter')) cur.classList.remove('enter', 'dir-r', 'dir-l'); // вход по нажатию ещё шёл (до 0,9 с)
  cur.setAttribute('aria-hidden', 'true');
  PV.pages.delete(t);
  PV.pages.set(from, { el: cur, html: PV.html, warm: true, fresh: true, t: from });
  const el = p.el;
  pvIds(el, false);
  el.id = 'content';
  el.removeAttribute('data-pv');
  if (['pv-hide', 'pv-warm', 'pv-cold'].some((k) => el.classList.contains(k))) el.classList.remove('pv-hide', 'pv-warm', 'pv-cold'); // обычно их уже нет: класс лишний раз не трогаем
  el._pvOff = false;
  el.removeAttribute('aria-hidden');
  PV.html = p.html;
  PV.moving = PV.moving.filter((m) => { m.k -= to; if (Math.abs(m.k) > 1) { pvHide(m.el); return false; } return true; });
  // вкладка может быть и не соседней по меню (нажатие через несколько вкладок; листание к странице, которая ещё уезжает после
  // такого нажатия) — номер берётся из меню, а полоска доедет оттуда, где она сейчас
  PV.indFrom = pvIndX(PV.off);
  PV.off += to * PV.w;
  PV.ti = Math.max(0, pvOrder().indexOf(t)); PV.side = to; // куда листали в последний раз (pvIdle: без content-visibility заранее — только та сторона)
  if (from === 'gacha') clearInterval(S.bhTimer); // карусель героев баннера — только на виду (на вход её запускает gachaPage)
  S.tab = t; S.renderedTab = t;
  ENTER = null; // догрузки страницы (ссылка, магазин, место) не продолжают «вход» — его не было
  PV.commit = true; PV.adopted = true;
  pvShell();
  fx.backdropFps(t === 'collection' ? 15 : 30);
  fx.gust(to, 0.35); // порыв живого фона в сторону перехода — как при нажатии на вкладку
  // вибрация, звук и порыв — сразу: замер с iPhone хозяина игры 10.12.2026 (180 свайпов, семь способов по очереди) разницы
  // без них не показал — пауза после отпускания та же (42–50 мс)
  haptic('soft'); snd.sfx('tab'); abyss.forgetBack();
  tut.emit('tab:' + t); if (!tap) tut.emit('swipe');
  return true;
}
// Нажатие на вкладку меню (10.12.2026, хозяин игры: «свайпы стали плавные, а вот нажатия на крутки, арена и т. д. с какой-то
// задержкой»): нажатие собирало экран заново — страница строится, раскладывается и рисуется (на iPhone 0,1–0,4 с), хотя та же
// страница уже лежит рядом собранной и нарисованной. Теперь, если страница вкладки собрана заранее, страницы едут к ней, как
// при листании (pvCommit и доезд; что нужно после перехода — pvAfter: гильдия, магазин и профиль сверяются с сервером тихо);
// вкладка через одну и дальше приезжает сразу, с той стороны, где стоит в меню. check — нажали не на саму кнопку меню
// (кнопка на странице или в окне, вызов из кода: «где взять», плитка верса — они могли сменить раздел или отбор): разметка
// собранной страницы сверяется с той, что собрала бы сборка экрана сейчас; у кнопки меню сверки нет — как у листания
// (разницу поправит тихая перерисовка после доезда). false — пути нет (страницы ещё нет или разметка другая, бой, открытие
// пака, сцена, обучение, «меньше движения»): H.tab собирает экран, как раньше
function pvGo(t, check) {
  if (!pvOn() || !stillOk(pvBusy()) || PV.drag) return false;
  const mid = !!PV.snap; // доезд ещё идёт (по вкладкам нажимают подряд) — страницы подхватываются на ходу, как пальцем
  if (!mid && PV.moving.length) return false;
  const order = pvOrder(), from = order.indexOf(S.tab), to = order.indexOf(t), cur = $('#content'), p = PV.pages.get(t);
  if (from < 0 || to < 0 || from === to || !cur || !p || !p.warm || !p.el.isConnected) return false;
  if (check) {
    const html = pvHtml(t);
    if (html !== p.html && !pvPatch(p.el, p.html, html)) return false;
    p.html = html;
  }
  const dir = to > from ? 1 : -1;
  swOff();
  let i0 = from * 100; // полоска меню — от прежней вкладки к новой, даже через несколько
  if (mid) {
    pvCatch();
    const ind = $('#app > .nav .nav-ind'), iw = ind?.offsetWidth;
    if (iw) i0 = (txOf(ind.style.transform) / iw) * 100; // посреди доезда — оттуда, где она сейчас
    // с той стороны, откуда приедет новая, ещё уезжает другая страница — её место занимает новая
    const j = PV.moving.findIndex((m) => m.k === dir && m.el !== p.el);
    if (j >= 0) pvHide(PV.moving.splice(j, 1)[0].el);
  } else PV.w = cur.clientWidth || innerWidth;
  Object.assign(SW, { on: false, dir: '', noLeft: false, base: 0, prev: dir < 0 ? t : null, next: dir > 0 ? t : null, ti: from });
  pvStart(dir);
  PV.drag = false;
  if (!pvCommit(dir, true)) { pvSnapEnd(true); return false; }
  PV.indFrom = i0;
  pvSnap();
  return true;
}
// Готовить страницу к показу в момент касания кнопки меню НЕЛЬЗЯ (так было 10.12.2026 с 15:20 до ~17:00 МСК в тестовом боте:
// на pointerdown её непрозрачность становилась 0,0004 вместо нуля, чтобы переход через ноль — движку iPhone он дорог — пришёлся
// на время, пока палец ещё на кнопке). iPhone, увидев, что за время касания спрятанное стало видимым, считает касание
// «наведением» (как на меню, которое раскрывается при наведении) и нажатие (click) не шлёт. Хозяин игры: «они теперь почти не
// работают, приходится несколько раз нажимать»; на записи экрана — по 3–5 касаний кнопки на одну смену вкладки, срабатывало
// только касание сразу вслед за прошлым (страница ещё оставалась «видимой»). То же даст любое «спрятанное → видимое» у
// элемента с кнопками в обработчике касания: opacity 0 → не 0, display, visibility. Стенд этого не показывает — ни Chrome,
// ни WebKit для Windows. Переход через ноль остался в самом нажатии: 5–65 мс по страницам (дольше всех «Коллекция»)
// Верх и меню — на месте, под новую вкладку: что поменялось в разметке, которую собрал бы render (билеты и почта в «Крутках»,
// точки на вкладках). Подпись экрана (appKey) — как у render, тогда тихая перерисовка после доезда узнает этот экран
function pvShell() {
  const t = S.tab;
  const m = S.me, tabs = navTabs(), ti = tabs.findIndex(([k]) => k === t), dots = navDots(m);
  const who = whoHtml(m), wallet = walletHtml(m), nav = navHtml(tabs, dots, '', ti, ti), top = $('#app > .top'), navEl = $('#app > .nav');
  if (who !== PV.who) { const w = top?.querySelector(':scope > .who'); if (w) w.innerHTML = who; }
  if (wallet !== PV.wallet) { const w = top?.querySelector(':scope > .wallet'); if (w) w.innerHTML = wallet; }
  let same = !!navEl;
  if (navEl) {
    // --to / --from (место полоски в стилях) — когда страницы встанут (pvSnapEnd): переменные наследуются всем меню, это
    // пересчёт его стилей; пока идёт доезд, полоску ведёт transform в стиле элемента
    const btns = navEl.querySelectorAll('button[data-t]');
    same = btns.length === tabs.length;
    btns.forEach((b, i) => {
      const k = b.dataset.t, on = k === t;
      if (tabs[i]?.[0] !== k) same = false;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      b.querySelector('.nav-icon')?.classList.toggle('dot', !!dots[k]);
    });
  }
  PV.who = who; PV.wallet = wallet;
  PV.shell = (who + wallet + nav).replace(DRIFT_T, '');
  appKey = same ? appHtml(who, wallet, '', PV.html, nav).replace(DRIFT_T, '') : ''; // другой набор вкладок — соберёт render после доезда
}
// Страница доехала и стала главной — то, что render делает после сборки (без входа страницы)
function pvAfter() {
  const c = $('#content'), m = S.me;
  if (!c || !m) return;
  pvThaw(c);
  fx.pageOn(c); // её ролики и петли: наблюдатели видимости спрашиваются заново (пока была спрятана, они молчали)
  fx.gyroWake(); // карта с наклоном (герои баннера) снова на экране: на спрятанной странице датчик стоит
  hsUpdate();
  dealBadgeSync();
  shopNavWatch(S.tab !== 'shop');
  fx.countUps(c);
  fx.setBackdrop({ island: m.island?.index ?? 0 });
  c.querySelectorAll('.gacha-cover').forEach((el) => fx.parallax(el));
  fx.liveLoops();
  if (S.tab === 'arena' && m.island) { const sid = fx.islandScene(m.island.index).id; setTimeout(() => stageLoad(sid), 2500); }
  gd.afterRender();
  kbSync(); tut.refresh(); albumLive(); chanGate();
  // как нажатие на вкладку: гильдия и магазин сверяются с сервером (H.tab), но без «скелета» — страница уже на экране.
  // Гильдия — gd.again, не gd.reset: reset выбрасывал данные открытой вкладки гильдии («Магазин», «Битва», «Обмен»), и тихая
  // перерисовка после доезда ставила на неё заготовку на всё время ответа сервера (11.12.2026, запись с основного)
  if (S.tab === 'guild') gd.again();
  if (S.tab === 'shop' && S.shop) api('shop', {}, { silent: true }).then((r) => { if (r) S.shop = r; if (S.tab === 'shop') render(false, true); }).catch(() => {});
  if (S.tab === 'profile') {
    // как нажатие на вкладку — ссылка для друзей и друзья сверяются с сервером, но тихо и без «скелета»: пришло другое — тихая
    // перерисовка поменяет тексты на месте (S.ref = null пересобирал бы страницу целиком и заново играл бы её появление)
    const fresh = (k, r) => { if (r) S[k] = r; if (S.tab === 'profile') render(false, true); };
    api('ref', {}, { silent: true }).then((r) => fresh('ref', r)).catch(() => {});
    if (S.profTab === 'friends') api('friends', {}, { silent: true }).then((r) => fresh('friends', r)).catch(() => {});
  }
  // соседние страницы — под новую вкладку: дальняя собирается заранее, ушедшие из соседей — прочь. Отложенная тихая
  // перерисовка после доезда идёт путём «разметка та же», а он соседние не трогает (тик раз в 30 с) — поэтому здесь
  pvSoon(350);
}
// листание прервали (вертикально повёл, второй палец, окно поверх) — страницы на место доездом
function pvAbort() {
  SW.on = false; swOff();
  if (!PV.drag) return;
  PV.drag = false;
  pvSnap();
}
// Нажали на меню, открылось окно или начался бой, пока палец ведёт или страницы доезжают, — страницы сразу на место
function pvFinish() {
  if (!PV.drag && !PV.snap && !PV.moving.length) return;
  // ведут пальцем — или палец подхватил страницы посреди доезда и ещё не повёл (ни PV.drag, ни PV.snap, а страницы не на месте)
  if (PV.drag || !PV.snap) { PV.drag = false; SW.on = false; swOff(); }
  pvSnapEnd(true);
}
// касание обрабатывают и сам элемент под пальцем (его могли убрать со страницы посреди жеста — тогда до document касание не
// всплывёт), и document; одно и то же событие — один раз (SW.ev)
const swOff = () => {
  const t = SW.tgt;
  SW.tgt = null;
  if (!t) return;
  t.removeEventListener('touchmove', swMove);
  t.removeEventListener('touchend', swEnd);
  t.removeEventListener('touchcancel', swEnd);
};
const swTouch = (list) => { for (let i = 0; i < list.length; i++) if (list[i].identifier === SW.id) return list[i]; return null; }; // тот палец, что начал
document.addEventListener('touchstart', (e) => {
  if (PV.drag) pvAbort(); // второй палец посреди листания (или потерянное касание) — страница на место
  SW.on = false; swOff();
  const p = e.touches[0], snapping = !!PV.snap;
  if (!p) return;
  const where = e.target.closest?.(snapping ? '.pages' : '#content');
  // посреди доезда палец может лечь на уезжающую страницу (она ещё видна и уже не главная): её ряды с прокруткой вбок,
  // поля и лента чата листанию не мешают — страницы подхватываются
  const gone = snapping && !!e.target.closest?.('.pages > [data-pv]');
  if (!canStart({ touches: e.touches.length, ...pvBusy(), drag: !!DRAG.on, typing: kbField(document.activeElement), inContent: !!where, x: p.clientX, width: innerWidth, blocked: !gone && swipeBlocked(e.target) })) return;
  if (snapping) pvCatch();
  let { prev, next, i } = neighbours(pvOrder(), S.tab);
  // после нажатия на вкладку через несколько сбоку ещё уезжает не соседняя по меню страница: листание в её сторону вернёт
  // именно её — что видно под пальцем, то и приедет (иначе главной стала бы соседняя по меню, а на экране осталась бы эта)
  for (const m of PV.moving) { const t = m.el.dataset.pv; if (t && m.k === -1) prev = t; else if (t && m.k === 1) next = t; }
  const t = evT(e);
  PV.w = $('#content')?.clientWidth || innerWidth;
  // noLeft — касание началось в ленте, где смахивание влево занято своим жестом (data-swl: чат гильдии — «ответить на
  // сообщение», 28.11.2026): влево вкладку не листаем, вправо — как везде
  Object.assign(SW, { on: true, id: p.identifier, x: p.clientX, y: p.clientY, x0: p.clientX, t, t0: t, dir: '', noLeft: !gone && !!e.target.closest?.('[data-swl]'), base: PV.off, pts: [{ t, x: p.clientX }], prev, next, ti: i, tgt: e.target, ev: null });
  e.target.addEventListener('touchmove', swMove, { passive: true });
  e.target.addEventListener('touchend', swEnd, { passive: true });
  e.target.addEventListener('touchcancel', swEnd, { passive: true });
}, { passive: true });
function swMove(e) {
  if (!SW.on || e === SW.ev) return;
  SW.ev = e;
  const t = evT(e);
  if (t < SW.t0) return; // движение со временем раньше касания — хвост прошлого жеста
  const p = swTouch(e.touches);
  if (!p) return;
  const dx = p.clientX - SW.x, dy = p.clientY - SW.y;
  if (!SW.dir) {
    const d = lockDir(dx, dy, SW.base ? 4 : SLOP); // посреди доезда — сразу за пальцем
    if (d === 'v') { SW.on = false; swOff(); if (PV.moving.length) { PV.drag = true; pvAbort(); } return; } // прокрутка вверх-вниз — не листание
    if (!d) return;
    if (SW.noLeft && dx < 0) { SW.on = false; swOff(); if (PV.moving.length) { PV.drag = true; pvAbort(); } return; }
    SW.dir = 'h';
    // страница едет от порога, а не от точки, где он замечен: несколько движений, склеенных занятым браузером в одно, не теряются
    SW.x0 = SW.x + Math.sign(dx) * (SW.base ? 4 : SLOP);
    if (!pvOn()) return;
    pvStart(dx < 0 ? 1 : -1);
  }
  if (!pvOn()) return;
  if (!stillOk(pvBusy())) { pvAbort(); return; } // открылось окно, бой, сцена, обучение — страница на место
  SW.pts.push({ t, x: p.clientX });
  if (SW.pts.length > 8) SW.pts.shift();
  const d = SW.base + p.clientX - SW.x0;
  if (d) pvSide(d < 0 ? 1 : -1); // палец повернул на другую сторону — показать и ту соседнюю
  const has = (k) => PV.moving.some((x) => x.k === k);
  pvPlace(dragOffset(d, { canPrev: has(-1), canNext: has(1), width: PV.w }));
}
function swEnd(e) {
  if (!SW.on || e === SW.ev) return;
  SW.ev = e;
  SW.on = false; swOff();
  const end = e.type === 'touchend' && !!swTouch(e.changedTouches || []);
  if (!pvOn()) { // «меньше движения»: как раньше — вкладка меняется нажатием на неё
    if (SW.dir !== 'h' || !end) return;
    const p = swTouch(e.changedTouches), dx = p.clientX - SW.x, dy = p.clientY - SW.y, dt = Math.max(1, evT(e) - SW.t);
    const far = Math.abs(dx) > Math.max(70, innerWidth * 0.22), flick = Math.abs(dx) > 40 && Math.abs(dx) / dt > 0.45;
    const next = dx < 0 ? SW.next : SW.prev;
    if ((far || flick) && Math.abs(dx) > Math.abs(dy) * 1.2 && next && stillOk(pvBusy())) { H.tab({ t: next }); tut.emit('swipe'); }
    return;
  }
  if (!PV.drag) { if (PV.moving.length) { PV.drag = true; pvAbort(); } return; } // легло посреди доезда и отпустило — доезжаем
  PV.drag = false;
  const has = (k) => PV.moving.some((x) => x.k === k);
  // где палец поднялся: последние движения перед отпусканием браузер может склеить и не донести по отдельности
  const up = end ? swTouch(e.changedTouches) : null;
  if (up && up.clientX !== SW.pts[SW.pts.length - 1].x) SW.pts.push({ t: evT(e), x: up.clientX });
  const to = end && stillOk(pvBusy()) ? pickTarget({ off: PV.off, v: velocity(SW.pts, evT(e)), moved: SW.pts[SW.pts.length - 1].x - SW.x, width: PV.w, canPrev: has(-1), canNext: has(1), caught: !!SW.base }) : 0;
  if (to) pvCommit(to);
  pvSnap();
}
document.addEventListener('touchmove', swMove, { passive: true });
document.addEventListener('touchend', swEnd, { passive: true });
document.addEventListener('touchcancel', swEnd, { passive: true });
// Касание где угодно: сборка страниц заранее (pvIdle) не начинается, пока палец на экране и сразу после (buildWait)
const pvTouch = (e) => {
  PV.down = e.touches.length > 0; PV.touchAt = performance.now();
  // страницы подхвачены посреди доезда, а пальцев на экране уже нет и это касание листание не вело (второй палец сбил его,
  // касание потерялось) — доезжаем; обычное отпускание ведёт swEnd
  if (!PV.down && !SW.on && PV.moving.length && !PV.drag && !PV.snap) { PV.drag = true; pvAbort(); }
};
for (const k of ['touchstart', 'touchend', 'touchcancel']) document.addEventListener(k, pvTouch, { passive: true, capture: true });
// палец ведёт дольше 5 с (карту наклоняют, ленту листают) — касание не «потерянное»: сборка ждёт от последнего движения
document.addEventListener('touchmove', () => { PV.touchAt = performance.now(); }, { passive: true, capture: true });
// спрятанная страница нарисована и лежит под главной: клавишей Tab (Telegram на компьютере) на её кнопку не попасть
document.addEventListener('focusin', (e) => { if (e.target?.closest?.('.pages > [data-pv]')) e.target.blur?.(); }, true);

// ---------- окна: свайп вниз закрывает ----------
// Окно едет за пальцем вниз, если его содержимое прокручено к самому верху; отпустил ниже трети высоты (или резким
// рывком) — окно уезжает и закрывается, как по нажатию на фон; иначе возвращается. Только касанием. Не мешает:
// прокрутке окна, полям ввода, лентам с горизонтальной прокруткой, наклону карты пальцем; в обучении выключено.
const SD = { ok: false, on: false, x0: 0, y0: 0, t0: 0, dy: 0, sheet: null };
const sheetDragBlocked = (target, sheet) => {
  for (let el = target; el && el !== sheet; el = el.parentElement) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.classList.contains('tilt')) return true;
    const cs = getComputedStyle(el);
    if (cs.touchAction === 'none') return true;
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2) return true;
  }
  return false;
};
document.addEventListener('touchstart', (e) => {
  SD.ok = SD.on = false;
  if (e.touches.length !== 1 || tut.isActive()) return;
  const sheet = e.target.closest?.('#overlay .sheet');
  if (e.target.closest?.('.world-room, .rd')) return; // общий чат и путь наград — окна во весь экран со своей прокруткой: вниз не смахиваются
  if (!sheet || sheet.scrollTop > 2 || sheetDragBlocked(e.target, sheet)) return;
  const p = e.touches[0];
  Object.assign(SD, { ok: true, x0: p.clientX, y0: p.clientY, t0: performance.now(), dy: 0, sheet });
}, { passive: true });
document.addEventListener('touchmove', (e) => {
  if (!SD.ok) return;
  const p = e.touches[0], dx = p.clientX - SD.x0, dy = p.clientY - SD.y0;
  if (!SD.on) {
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
    // вниз и почти отвесно, содержимое у самого верха — тянем окно; иначе это прокрутка, не мешаем
    if (dy <= 0 || Math.abs(dx) > dy * 0.8 || SD.sheet.scrollTop > 2 || !SD.sheet.isConnected) { SD.ok = false; return; }
    SD.on = true;
    sheetUnderOff(); // окно поедет вниз — из-под него должна показаться страница
    SD.sheet.style.animation = 'none';
    SD.sheet.style.transition = 'none';
  }
  e.preventDefault(); // окно тянется — страница и окно не прокручиваются
  SD.dy = Math.max(0, dy);
  SD.sheet.style.transform = `translateY(${SD.dy.toFixed(1)}px)`;
}, { passive: false });
const sheetDragEnd = () => {
  if (!SD.ok || !SD.on) { SD.ok = SD.on = false; return; }
  SD.ok = SD.on = false;
  const sheet = SD.sheet, h = sheet.offsetHeight, v = SD.dy / Math.max(1, performance.now() - SD.t0);
  if (sheet.isConnected && (SD.dy > Math.min(h * 0.33, 220) || (SD.dy > 50 && v > 0.55))) {
    haptic('soft');
    const wrap = sheet.parentElement;
    wrap.dataset.swiped = '1'; // уезжает сама — без «призрака» закрытия
    wrap.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    sheet.animate([{ transform: `translateY(${SD.dy}px)` }, { transform: `translateY(${h + 40}px)` }], { duration: 220, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' })
      .finished.then(() => { if ($('#overlay .sheet') === sheet) dismissSheet(); });
  } else {
    sheet.style.transition = 'transform .24s cubic-bezier(.2, .9, .3, 1)';
    sheet.style.transform = '';
    setTimeout(() => { if (!SD.on) { sheet.style.transition = ''; sheetUnder(); } }, 260);
  }
};

// Под открытым окном (листом) страница не рисуется. Всё, что ниже верхнего края окна (с его скруглением), окно закрывает
// целиком, и там #content и меню обрезаются (clip-path): на экране не меняется ни одна точка, а видеочипу не нужно держать
// растр закрытой страницы. Ролики под окном встают сами — наблюдатели видимости в fx.js считают обрезанное невидимым.
// 15.11.2026, игрок с Android: «когда в баннере нажимаешь на любого персонажа, то оформление сильно багается» — карточка
// тянки рисовалась кусками: видеочипу не хватало памяти на страницу круток (обложка, герои баннера, их ролики) и окно
// разом. Стенд (экран 390×844 @3x, флаг Chrome --force-gpu-mem-available-mb): карточке поверх баннера было нужно больше
// 192 МБ (целая — при 256), с обрезкой хватает 160. Пока окно выезжает, его тянут пальцем или оно уезжает — обрезки нет.
const SHEET_UNDER = ['#content', '#app > .nav'];
let underTimer = 0, underRaf = 0, underSettled = null;
// Вечные анимации, ролики и живой фон под окном стоят (30.11.2026, fx.js pauseUnder). Окно во весь экран (путь наград, общий
// чат, «Выбор карт») непрозрачно и без скругления — под ним страницы не видно вовсе; ждёт под другим окном (sheetKeep) — тоже.
const sheetKept = () => $('#overlay > .sheet-under > .sheet');
const sheetWhole = (sh) => {
  if (!sh) return false;
  const r = sh.getBoundingClientRect();
  return r.top <= 0.5 && r.left <= 0.5 && r.right >= innerWidth - 0.5 && r.bottom >= innerHeight - 1 && !(parseFloat(getComputedStyle(sh).borderTopLeftRadius) || 0);
};
function sheetUnderOff() {
  clearTimeout(underTimer);
  cancelAnimationFrame(underRaf);
  if (sheetWhole(sheetKept())) { fx.pauseUnder([{ root: $('#app'), line: -1 }], true); return; } // страница закрыта ждущим окном
  for (const s of SHEET_UNDER) { const el = $(s); if (el?.style.clipPath) el.style.clipPath = ''; }
  fx.resumeUnder();
}
function sheetUnder() {
  clearTimeout(underTimer);
  cancelAnimationFrame(underRaf);
  const sheet = $('#overlay .sheet');
  if (!sheet || SD.on) return sheetUnderOff();
  // окно ещё выезжает (или доигрывает «вдох» после перетаскивания) — ждём, пока встанет
  const moving = sheet.getAnimations().some((a) => a.playState === 'running' && isFinite(a.effect?.getComputedTiming().endTime));
  if (moving || sheet.style.transform) { underSettled = null; sheetUnderOff(); underTimer = setTimeout(sheetUnder, 120); return; }
  // Окно только что доехало — ждём, пока нарисуется кадр: в движке Safari анимация въезда уже «finished», а место окна ещё с её
  // последнего кадра (низ на 4 px выше экрана), и страница под окном так и оставалась необрезанной (30.11.2026)
  if (underSettled !== sheet) { underSettled = sheet; sheetUnderOff(); underRaf = requestAnimationFrame(() => { underRaf = requestAnimationFrame(sheetUnder); }); return; }
  const r = sheet.getBoundingClientRect();
  if (r.bottom < innerHeight - 1) return sheetUnderOff(); // окно не до низа экрана — страница под ним видна
  const line = r.top + (parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0) + 2;
  const kept = sheetKept(), whole = sheetWhole(sheet) || sheetWhole(kept), edge = whole ? Math.min(line, 2) : line;
  for (const s of SHEET_UNDER) {
    const el = $(s);
    if (!el) continue;
    const b = el.getBoundingClientRect(), cut = Math.floor(b.bottom - Math.max(edge, b.top));
    const v = cut > 0 ? `inset(0 0 ${cut}px 0)` : '';
    if (el.style.clipPath !== v) el.style.clipPath = v;
  }
  const parts = whole ? [{ root: $('#app'), line: -1 }] : SHEET_UNDER.map((s) => ({ root: $(s), line }));
  if (kept) parts.push({ root: kept, line });
  fx.pauseUnder(parts, whole, r.left <= 0.5 && r.right >= innerWidth - 0.5 ? line : 0);
}
// окно поменяло высоту (новое содержимое, клавиатура) — край сдвинулся
if ('ResizeObserver' in window) {
  const underRO = new ResizeObserver(() => { if ($('#overlay .sheet')) sheetUnder(); });
  new MutationObserver(() => { underRO.disconnect(); const sh = $('#overlay .sheet'); if (sh) underRO.observe(sh); else { underSettled = null; sheetUnderOff(); } })
    .observe($('#overlay'), { childList: true });
}
addEventListener('resize', () => { if ($('#overlay .sheet')) sheetUnder(); });
// под сценой страница скрыта целиком, её анимации начались заново; у страниц, собранных заранее, — тоже начались бы при показе
// (вход страницы посреди листания, вечные — поверх оживлённых): прочь, соберутся заново
fx.onUncover(() => { pvDrop(); pvSoon(); if ($('#overlay .sheet')) sheetUnder(); });
document.addEventListener('touchend', sheetDragEnd, { passive: true });
document.addEventListener('touchcancel', sheetDragEnd, { passive: true });
document.addEventListener('scroll', (e) => { const k = hsKey(e.target); if (k) { (S.hsLeft ||= {})[k] = e.target.scrollLeft; hsUpdate(); } }, true);
H.hsArrow = (d, el) => {
  const row = el.parentElement.querySelector(HS_ROW);
  row?.scrollBy({ left: Number(d.dir) * Math.max(120, row.clientWidth * 0.7), behavior: fx.reduced ? 'auto' : 'smooth' });
  setTimeout(hsUpdate, 450);
};
addEventListener('resize', () => hsUpdate());

// ---------- экранная клавиатура ----------
// Когда открывается клавиатура, видимая часть игры становится ниже: на одних телефонах сжимается само окно, на других
// клавиатура ложится поверх страницы. Игра — колонка на всю высоту окна с меню внизу, поэтому меню вставало прямо над
// клавиатурой (14.11.2026, первый баг закрытого теста гильдий: «вся панель нижняя подымается вверх»). Первая правка
// прятала меню, когда окно сжималось больше чем на 120 px: на iPhone окно сжимается не сразу, и посреди подъёма
// клавиатуры меню пропадало рывком («криво приподнимается поле с сообщениями»).
// Теперь порога нет: пока курсор в поле ввода, игра занимает ровно видимую высоту, а меню уезжает за её нижний край на
// столько, на сколько клавиатура её укоротила (но не больше своей высоты) — на экране меню стоит на месте, и
// клавиатура его накрывает; дальше вместе с краем клавиатуры поднимается то, что над меню (строка ввода чата).
// Раскладка на каждом шаге зависит только от видимой высоты, поэтому не важно, сжимается окно плавно, рывками или с
// опозданием. Курсор ушёл из поля — ещё 0,6 с ведём так же (клавиатура закрывается), потом высота принимается за
// обычную. Класс ux-kb на <html> (конец skin.css) — «идёт набор текста»: на телефоне ставится сразу, как курсор встал
// в поле. На компьютере (мышь) всё включается, только если окно сжалось больше чем на 120 px.
// iPhone (15.11.2026, запись экрана хозяина игры: «в боте пролаг какой-то»). Telegram двигает своё поле ввода вместе с
// клавиатурой, а странице телефон сообщает о клавиатуре только в конце её подъёма (о закрытии — ещё на 0,3–0,4 с
// позже): строка ввода чата на 0,4–0,6 с уходила под клавиатуру и появлялась над ней рывком, а при закрытии висела в
// воздухе. Поэтому на iPhone раскладка телефон не ждёт (kbRide): курсор встал в поле — видимая высота сразу едет к той,
// что будет с клавиатурой (её высота помнится с прошлого раза, в первый раз — по размеру экрана), по кривой самой
// клавиатуры, снятой по кадрам записи (подъём — 1 − (1 − x)³ за 280 мс, спуск — почти ровно за 165 мс); курсор ушёл —
// едет обратно. Что сообщил телефон, потом только сверяется (kbHold): совпало — на экране ничего не меняется, нет —
// раскладка доезжает до настоящей высоты. Нижний отступ меню на это время закреплён: с клавиатурой телефон убирает
// отступ под полосу «домой», и строка ввода в первый же кадр проваливалась на него.
const KB = { full: 0, was: false, until: 0, t: 0, min: 120, touch: !!window.matchMedia?.('(pointer: coarse)').matches,
  shown: 0, ride: null, pin: false, navH: 0,
  ios: /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) };
const kbField = (el) => !!el && !el.readOnly && !el.disabled
  && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/.test(el.type)));
KB.clip = window.CSS?.supports?.('overflow', 'clip') ? 'clip' : 'hidden';
$('#app')?.addEventListener('scroll', (e) => { if (e.target === e.currentTarget && e.target.scrollTop) e.target.scrollTop = 0; }); // старый Safari: clip нет
const kbSeen = () => Math.round(Math.min(innerHeight, window.visualViewport?.height || innerHeight)); // видимая высота
// lead — на сколько миллисекунд вперёд считать: кадр страницы попадает на экран через кадр-полтора после расчёта, а
// клавиатуру рисует сам телефон, без задержки
const KB_UP = { ms: 280, lead: 24, at: (x) => 1 - (1 - x) ** 3 }, KB_DOWN = { ms: 165, lead: 24, at: (x) => 1 - (1 - x) ** 1.35 };
const KB_FIX = { ms: 140, lead: 0, at: (x) => 1 - (1 - x) ** 2 }; // прогноз не сошёлся с телефоном — доезжаем до настоящей высоты
// Высота клавиатуры iPhone: какой была в прошлый раз, в первый — по экрану (с полосой подсказок: 260 и 271 pt у
// экранов без выреза, 336 и 346 pt — с вырезом). Экран на боку — не гадаем.
function kbHeight() {
  if (innerWidth > innerHeight) return 0;
  let k = 0;
  try { k = Number(localStorage.getItem('uwuKb')) || 0; } catch {}
  if (k > KB.min && k < KB.full * 0.7) return k;
  if (!/iPhone|iPod/.test(navigator.userAgent)) return 0;
  const w = Math.min(screen.width, screen.height), tall = Math.max(screen.width, screen.height) >= 780;
  return tall ? (w >= 410 ? 346 : 336) : (w >= 410 ? 271 : 260);
}
const kbSave = (k) => { try { localStorage.setItem('uwuKb', String(k)); } catch {} };
// Раскладка под клавиатуру высотой cut: игра занимает видимую высоту, меню уходит за её нижний край
function kbLay(cut) {
  const app = $('#app'), nav = app?.querySelector(':scope > .nav');
  KB.shown = cut;
  if (!app) return;
  if (KB.touch ? cut > 0 : cut > KB.min) {
    app.style.height = `${KB.full - cut}px`;
    app.style.overflow = KB.clip; // меню за нижним краем не должно делать игру прокручиваемой (телефон сам листает к полю с курсором)
    if (nav) nav.style.marginBottom = `${-Math.min(KB.ride ? KB.navH : nav.offsetHeight, cut)}px`;
  } else if (app.style.height) {
    app.style.height = '';
    app.style.overflow = '';
    if (nav) nav.style.marginBottom = '';
  }
}
// Поле с курсором посреди страницы (поиск гильдии) клавиатура закрыла бы собой: страница под ним листается ровно на
// столько, на сколько край клавиатуры зашёл на поле, — оно едет вверх вместе с ней, как строка ввода чата.
function kbReveal() {
  const el = document.activeElement, app = $('#app');
  if (!kbField(el) || !app?.contains(el)) return;
  const over = el.getBoundingClientRect().bottom - (KB.full - KB.shown - 10);
  if (over <= 0) return;
  for (let p = el.parentElement; p && p !== app; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) { p.scrollTop += over; return; }
  }
}
// Раскладка едет к высоте to сама, не дожидаясь телефона: каждый кадр — своя видимая высота. Раскладка зависит только
// от неё, поэтому лента чата и строка ввода идут за ней так же, как шли бы за настоящей клавиатурой.
function kbRide(to, how) {
  const nav = $('#app')?.querySelector(':scope > .nav'), was = KB.ride;
  if (was) cancelAnimationFrame(was.raf);
  if (nav && to > 0 && !KB.pin && !KB.shown) { nav.style.paddingBottom = getComputedStyle(nav).paddingBottom; KB.pin = true; }
  if (nav && !was) KB.navH = nav.offsetHeight;
  const r = KB.ride = { to, from: KB.shown, t0: performance.now(), how, raf: 0, done: 0, seen: -1, calm: 0 };
  kbTrace(`ride${to}`, kbSeen());
  const step = (now) => {
    if (KB.ride !== r) return;
    const x = Math.min(1, Math.max(0, now - r.t0 + how.lead) / how.ms);
    kbLay(Math.round(r.from + (r.to - r.from) * how.at(x)));
    if (r.to > 0) kbReveal();
    if ($('#toast')?.firstElementChild) toastPlace();
    if (x < 1) { r.raf = requestAnimationFrame(step); return; }
    r.done = now;
    kbSync('rode'); // доехали — дальше сверяемся с тем, что сообщает телефон
  };
  r.raf = requestAnimationFrame(step);
  clearTimeout(KB.t2);
  KB.t2 = setTimeout(kbSync, how.ms + 100, 'tick');
}
// Пока раскладка едет по прогнозу или ждёт подтверждения, настоящая высота (raw — сколько забрала клавиатура) только
// сверяется. Подтверждение открытия: высота уменьшилась и 0,22 с не меняется (iPhone порой докладывает её в несколько
// приёмов) или сразу совпала с прогнозом; закрытия — вернулась. Телефон молчит 1,3 с (клавиатуры нет — внешняя) —
// верим тому, что есть. true — раскладку пока ведёт прогноз.
function kbHold(raw, t) {
  const r = KB.ride;
  if (!r.done) {
    if (t - r.t0 < r.how.ms + 80) return true;
    cancelAnimationFrame(r.raf); // кадры страницы встали (телефон занят) — доезжаем по времени, а не ждём следующего кадра
    kbLay(r.to);
    r.done = t;
  }
  if (r.how === KB_FIX) { KB.ride = null; return false; }
  if (raw !== r.seen) { r.seen = raw; r.calm = t; }
  const up = r.to > 0, agreed = up ? raw > KB.min && (Math.abs(raw - r.to) <= 2 || t - r.calm >= 220) : raw <= 2;
  if (agreed || t - r.done >= 1300) {
    KB.ride = null;
    if (up && agreed) kbSave(raw);
    return false;
  }
  clearTimeout(KB.t2);
  KB.t2 = setTimeout(kbSync, 110, 'hold');
  return true;
}
// Что телефон сообщает о клавиатуре — в журнал сервера, только в режиме разработки (тестовый бот): когда и какими
// приёмами приходит высота, видно только на настоящем телефоне. Уходит одним запросом через 2,5 с после последнего события.
function kbTrace(tag, h) {
  if (!S.roster?.dev || !IN_TG) return;
  const vv = window.visualViewport;
  if (!KB.probe) {
    KB.probe = document.createElement('i');
    KB.probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)';
    document.body.append(KB.probe);
  }
  const log = KB.log || (KB.log = []);
  if (log.length < 150) {
    log.push([Math.round(performance.now()), String(tag || ''), h, innerHeight, Math.round(vv?.height || 0), Math.round(vv?.offsetTop || 0),
      Math.round(tg?.viewportHeight || 0), KB.shown, Math.round(parseFloat(getComputedStyle(KB.probe).paddingBottom) || 0)]);
  }
  clearTimeout(KB.lt);
  KB.lt = setTimeout(() => {
    const sent = KB.log;
    KB.log = null;
    api('client/kbtrace', { log: sent, ua: navigator.userAgent, k: kbHeight(), screen: [screen.width, screen.height] }, { silent: true }).catch(() => {});
  }, 2500);
}
function kbSync(tag) {
  const h = kbSeen(), el = document.activeElement, typing = kbField(el), t = performance.now();
  // общий чат (окно .world-room) — по видимой высоте: строка ввода над клавиатурой
  const room = document.querySelector('#overlay .world-room');
  if (room) {
    const wrap = room.closest('.sheet-wrap');
    wrap.style.height = h + 'px';
    wrap.style.top = (window.visualViewport?.offsetTop || 0) + 'px';
  }
  const began = typing && !KB.was, ended = KB.was && !typing;
  if (ended) { KB.until = t + 600; clearTimeout(KB.t); KB.t = setTimeout(kbSync, 650, 'late'); } // клавиатура закрывается
  KB.was = typing;
  const closing = !typing && t < KB.until;
  if (h > KB.full || (!typing && !closing && !KB.ride)) KB.full = h; // высота без клавиатуры
  const raw = KB.full - h, cut = typing || closing ? raw : 0; // сколько высоты забрала клавиатура
  document.documentElement.classList.toggle('ux-kb', typing && (KB.touch || cut > KB.min));
  kbTrace(tag, h);
  if (KB.ios && KB.touch) {
    const up = KB.ride ? KB.ride.to > 0 : null; // куда раскладка едет сейчас: вверх, вниз или стоит (null)
    // вверх — если клавиатуры сейчас нет (и телефон не показывает видимую часть урезанной) или раскладка как раз едет вниз
    if (began && up !== true && (up === false || (raw <= KB.min && innerHeight - h <= KB.min))) { const k = kbHeight(); if (k) kbRide(k, KB_UP); }
    else if (ended && up !== false && (KB.shown > 0 || KB.ride)) { if (raw > KB.min && up === null) kbSave(raw); kbRide(0, KB_DOWN); }
  }
  const app = $('#app');
  // клавиатура легла поверх страницы, и телефон сдвинул страницу к полю: поле и так над клавиатурой — возвращаем
  if ((typing || closing) && innerHeight - h > 1 && app?.contains(el) && (scrollY > 0 || (window.visualViewport?.offsetTop || 0) > 0)) scrollTo(0, 0);
  if (KB.ride && kbHold(raw, t)) return;
  if (KB.ios && KB.touch && Math.abs(cut - KB.shown) > 8 && (KB.shown > 0 || cut > KB.min)) { kbRide(cut, KB_FIX); return; }
  kbLay(cut);
  if (KB.pin && !typing && !KB.shown) { // клавиатуры нет — нижний отступ меню снова решает телефон
    const nav = app?.querySelector(':scope > .nav');
    if (nav) nav.style.paddingBottom = '';
    KB.pin = false;
  }
  if ($('#toast')?.firstElementChild) toastPlace(); // уведомление на экране — оно над клавиатурой и над строкой ввода
}
KB.full = kbSeen();
addEventListener('resize', () => kbSync('win'));
window.visualViewport?.addEventListener('resize', () => kbSync('vvr'));
window.visualViewport?.addEventListener('scroll', () => kbSync('vvs'));
tg?.onEvent?.('viewportChanged', (e) => kbSync(e?.isStateStable ? 'tgs' : 'tg'));
document.addEventListener('focusin', () => kbSync('in'));
document.addEventListener('focusout', () => setTimeout(kbSync, 0, 'out'));

// ---------- старт ----------
async function boot() {
  fx.probePerf();
  fx.initBackdrop();
  try {
    tg?.ready();
    tg?.expand();
    tg?.disableVerticalSwipes?.();
    tg?.setHeaderColor?.('#1a1030');
    tg?.setBackgroundColor?.('#130b22');
    // свернули в плашку — усыпляем анимации и фон, развернули — будим
    tg?.onEvent?.('deactivated', () => fx.sleepNow());
    tg?.onEvent?.('activated', () => fx.wakeNow());
  } catch {}
  try {
    if (new URLSearchParams(location.search).has('perf') || tg?.initDataUnsafe?.start_param === 'perf' || localStorage.getItem('uwuPerfHud') === '1') fx.perfHud(true);
  } catch {}
  // Состав карт и профиль index.html запросил ещё до запуска кода (window.__boot); нет — запрашиваем сейчас, оба сразу.
  const early = window.__boot || {};
  // одна попытка (public/net.js attempt): обрыв, нет ответа за NET.timeout или страница Cloudflare вместо игры — отказ
  const once = (url, init) => attempt(url, init).then((j) => { if (!j) throw new Error('net'); return j; });
  const getRoster = () => once('/api/roster' + (lang() === 'en' ? '?lang=en' : ''), {});
  const getMe = () => once('/api/me', {
    method: 'POST',
    headers: IN_TG ? { 'content-type': 'application/json', 'x-lang': lang(), 'x-init-data': tg.initData }
      : { 'content-type': 'application/json', 'x-lang': lang(), 'x-dev-user': devUser, ...(devStart ? { 'x-dev-start': devStart } : {}) },
    body: '{}',
  }).then((j) => { j.__at = Date.now(); return j; });
  // Запрос мог оборваться: связь пропала посреди ответа («Load failed» на iPhone, 20.11.2026 у игрока на iOS — запуск
  // вставал на состав карт, экран загрузки висел навсегда). Не вышло — ещё попытки с паузой, пока с начала не пройдёт
  // NET.window (03.12.2026: туннель до сервера переподключается 10–30 с, а двух попыток за 2,5 с на это не хватало);
  // ранний запрос index.html ждём не дольше NET.timeout. Ответ с ошибкой сервера (ok: false) не повторяется — это не обрыв
  const again = async (first, get) => {
    const t0 = Date.now();
    try { return await Promise.race([first, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), NET.timeout))]); } catch {}
    for (let i = 0; ; i++) {
      const gap = NET.gaps[Math.min(i, NET.gaps.length - 1)];
      if (Date.now() - t0 + gap >= NET.window) break;
      await sleep(gap);
      try { return await get(); } catch {}
    }
    throw new Error($t('Пропал интернет. Как только он вернётся, нажми «Попробовать снова».'));
  };
  const rosterP = again(early.roster || getRoster(), getRoster);
  const meP = again((IN_TG && early.me) || getMe(), getMe);
  meP.catch(() => {}); // разберётся ниже: пока ждём состав карт, отказ не должен считаться необработанным
  let r;
  try { r = await rosterP; } catch (e) {
    $('#app').innerHTML = errScreen($t('Не получилось войти'), e.message, false);
    fx.hideSplash();
    return;
  }
  setRoster(r.data);
  let first, guildInv = 0;
  try {
    const j = await meP.catch((e) => ({ ok: false, error: e.message }));
    if (!j.ok) throw new Error(j.error);
    // разница часов с сервером — по моменту ответа (ранний ответ мог ждать, пока запустится код)
    S.me = j.me; S.offset = j.me.now - (j.__at || Date.now());
    checkVerses(); // запомнить, какие версы уже собраны, чтобы сцена играла только на новом
    checkTitles();
    first = j.created;
    if (j.data?.granted?.length) toast(`${$t('Друзья принесли награды: {0}', j.data.granted.length)}`);
    guildInv = j.data?.guildInvite || 0; // приглашение в гильдию через /start у бота (server/api.js)
  } catch (e) {
    $('#app').innerHTML = errScreen($t('Не получилось войти'), e.message || $t('Не удалось войти'), false);
    fx.hideSplash();
    return;
  }
  render();
  fx.hideSplash();
  pvSoon(150); // вкладки для листания — сразу, под уходящей заставкой: первый свайп бывает через секунду после входа
  startDuelInbox(); // входящие вызовы на живой бой
  pay.resume(); // заказ за деньги ещё ждёт оплату (игру закрыли посреди неё) — ждём дальше (public/pay.js)
  // ссылка-приглашение в гильдию: startapp=g_<id> (в разработке — ?start=g_<id>) или /start g_<id> у бота
  try { const sp = /^g_(\d{1,12})$/.exec(tg?.initDataUnsafe?.start_param || devStart || ''); if (sp || guildInv) gd.invite(sp ? Number(sp[1]) : guildInv); } catch {}
  setTimeout(glassCss, 2500); // стекло не собранных карт — растр заранее, к открытию коллекции он уже готов
  setTimeout(bfx.prepareSprites, 3500); // спрайты эффектов боя — тоже заранее, по одному в свободное время
  // ?scene=onepiece-1 — посмотреть сцену выпадения карты без крутки
  const sceneId = qs.get('scene');
  // ?scene=ny-lights — гирлянда новогоднего ивента: окно на «Гирлянде», все 12 огней загораются по очереди (public/newyear.js
  // demoLights; на стенде ивент должен идти — NY_PREVIEW=1)
  if (sceneId === 'ny-lights') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => ny?.demoLights(), 400));
    wait();
    return;
  }
  // сцена готова раньше карты (верс ещё не в ростере) — показать её с картой-заглушкой, только здесь и только в этой вкладке
  const draft = sceneId && !S.CARDS[sceneId] ? scenes.draft(sceneId) : null;
  if (draft) S.CARDS[sceneId] = { id: sceneId, ...draft, verse: 'special', rarity: 'mythic', base: { beauty: 280 }, art: null };
  if (sceneId && S.CARDS[sceneId]) {
    const c = S.CARDS[sceneId];
    const opts = { cardHtml: cardHtml(sceneId, { preview: true, anim: true }), label: esc(S.roster.rarity[c.rarity].label), name: esc(c.name), sub: `${$t('{0} · Новая', esc(S.VERSES[c.verse].name))}`, art: artSrc(c, true) };
    // Legendary — своя сцена (fx.legendReveal), Mythic — реестр сцен
    const play = () => (c.rarity === 'legendary' ? fx.legendReveal({ ...opts, sub: esc(S.VERSES[c.verse].name), badge: $t('Новая!'), back: fx.backSrc('legendary', c.verse), look: scenes.legendLook(c.verse) }) : scenes.play(sceneId, opts));
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(play, 300)); // после заставки
    wait();
    return;
  }
  // ?scene=star-onepiece-1 — сцена «Новая звезда» без прокачки
  if (sceneId?.startsWith('star-') && S.CARDS[sceneId.slice(5)]) {
    const id = sceneId.slice(5), c = S.me.cards[id];
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => fx.starUpScene({ cardHtml: cardHtml(id, { noVerse: true, preview: true, big: true }), name: esc(S.CARDS[id].name),
      stars: Math.max(1, c?.stars || 2), beautyFrom: Math.round((c?.stats?.beauty || 800) * 0.85), beautyTo: c?.stats?.beauty || 800, cap: c?.cap || 20 }), 300));
    wait();
    return;
  }
  // ?scene=transform-onepiece-3 — сцена Преображения, ?scene=redstar-onepiece-3 — «Звезда Преображения» (2-я):
  // без прокачки и без начислений, со звуком после первого нажатия. Второй арт — если он есть у карты.
  const tfM = /^(transform|redstar)-(.+)$/.exec(sceneId || '');
  if (tfM && S.CARDS[tfM[2]]) {
    const id = tfM[2], c = S.CARDS[id], b0 = c.base.beauty * 4;
    const play = () => (tfM[1] === 'transform'
      ? fx.transformScene({ before: cardHtml(id, { noVerse: true, preview: true, big: true, unit: { beauty: b0, stars: 5, alt: 0 } }),
        after: cardHtml(id, { noVerse: true, preview: true, big: true, unit: { beauty: Math.round(b0 * 1.05), stars: 6, alt: 1 } }), name: esc(c.name), cap: 60,
        beautyFrom: b0, beautyTo: Math.round(b0 * 1.05) })
      : fx.starUpScene({ cardHtml: cardHtml(id, { noVerse: true, preview: true, big: true, unit: { beauty: b0, stars: 7, alt: 1 } }), name: esc(c.name),
        stars: 2, max: 5, red: true, beautyFrom: b0, beautyTo: Math.round(b0 * 1.05), cap: 70 }));
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(play), 300));
    wait();
    return;
  }
  // ?scene=vs — заставка «vs» перед боем, по кругу (demoVs: &k=, &opp=, &streak=). Идёт сразу, без «нажми — покажу со
  // звуком»: звук браузер включит с первого нажатия, а нажатие и так уводит заставку на следующий круг
  if (sceneId === 'vs') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(demoVs, 300));
    wait();
    return;
  }
  // ?scene=trials — экран Испытаний (ничего не начинается, пока не нажмёшь «В бой»)
  if (sceneId === 'trials') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(openTrials, 300));
    wait();
    return;
  }
  // ?scene=levelup — сцена нового уровня игрока без начислений (проводница в позе «показывает карту», mascot-show); &lv=N — на какой
  // уровень (по умолчанию следующий за своим), награда и что открылось — как в настоящей сцене (levelUpPerks)
  if (sceneId === 'levelup') {
    const to = Number(qs.get('lv')) >= 2 ? Number(qs.get('lv')) : (S.me.level || 4) + 1, lv = to - 1;
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(() => fx.levelUp({ from: lv, to, perks: levelUpPerks(lv, to) })), 300));
    wait();
    return;
  }
  // ?scene=title-connoisseur — сцена «Новый титул» без получения
  if (sceneId?.startsWith('title-')) {
    const k = sceneId.slice(6);
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => fx.titleUnlock({ name: esc(S.me.profile.titleNames?.[k] || k), sub: $t('Титул видно в профиле, у друзей и в таблице лидеров'), avatar: playerAva(myAva()) }), 300));
    wait();
    return;
  }
  // ?scene=skills — навыки в бою без игры: открывается свой бой, бойцы на подиуме по очереди применяют навыки
  if (sceneId === 'queens' || sceneId === 'bosses') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(demoQueens), 300));
    wait();
    return;
  }
  if (sceneId === 'skills') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(demoSkills), 300));
    wait();
    return;
  }
  // ?scene=emotes — живые стикеры в бою по очереди, свой и соперника, с голосом
  if (sceneId === 'emotes') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(demoEmotes), 300));
    wait();
    return;
  }
  // ?scene=boss-<id> — заставка босса перед боем Испытания (например, boss-sukuna)
  const bossM = /^boss-(.+)$/.exec(sceneId || '');
  if (bossM && S.CARDS[bossM[1]]?.boss) {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(() => demoBossIntro(bossM[1])), 300));
    wait();
    return;
  }
  // ?scene=abilities — анимации способностей без игры (&only=poison,steal — только эти; &foe=1 — применяет соперник;
  // &manual=1 — не по кругу, а по вызову window.__abDemo(id): так снимает стенд; &card=ft-4 — применяет эта карта:
  // каноничный приём Mythic)
  if (sceneId === 'abilities') {
    const run = () => demoAbilities(qs.get('only') || '', qs.get('foe') === '1', qs.get('manual') === '1', qs.get('card') || '');
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => (qs.get('manual') === '1' ? run() : withSound(run)), 300));
    wait();
    return;
  }
  // ?scene=chest | podium | buy — сундук дня, сундук подиума, покупка: со звуками и полётом искр, ничего не начисляется
  // ?scene=result-win | result-loss — окно итога боя на примере: рейтинг, награды, сундук, «Звезда боя»; ничего не начисляется
  if (sceneId === 'result-win' || sceneId === 'result-loss') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(() => demoResult(sceneId === 'result-win')), 300));
    wait();
    return;
  }
  // ?scene=abyss-result&k=kept | new | part | held | loss | half | chest | stale — итог боя Бездны на примере (abyss.demoResult): лист
  // читается как обычно, ничего не начисляется; «Ещё раз» в просмотре только закрывает окно
  if (sceneId === 'abyss-result') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(() => abyss.demoResult(qs.get('k') || 'kept')), 300));
    wait();
    return;
  }
  if (sceneId === 'chest' || sceneId === 'podium' || sceneId === 'buy') {
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => withSound(() => demoReward(sceneId)), 300));
    wait();
    return;
  }
  // ?scene=island-3 — сцена «Новый остров» (номер с нуля) без боя; острова с 10-го — двузначные (island-12 — Звёздный трон)
  const islM = /^island-(\d{1,2})$/.exec(sceneId || '');
  if (islM && S.roster.islands?.[+islM[1]]) {
    const k = +islM[1], x = S.roster.islands[k];
    const wait = () => (document.getElementById('splash') ? setTimeout(wait, 100) : setTimeout(() => islandArrive({ index: k, name: x.name, reward: x.firstReward || null }), 300));
    wait();
    return;
  }
  tut.initHints(); // подсказки по ходу игры — сами ждут, пока идёт обучение
  // Где остановился в обучении: сервер, а если он не знает (старая версия) — сохранение в самом телефоне.
  let localTut = {};
  try { localTut = JSON.parse(localStorage.getItem('uwuTut:' + S.me.id) || '{}'); } catch {}
  if (S.me.tutorial && !S.me.tutorial.done) {
    tut.start(Math.max(S.me.tutorial.step || 0, localTut.active ? localTut.step || 0 : 0));
  } else if (!S.me.tutorial && localTut.active) { // сервер старый и про обучение не знает
    tut.start(localTut.step || 0);
  } else if (p2.seasonReport()) {
    // показали итоги прошлого сезона
  } else if (first) {
    openSheet(`<h2>${$t('Добро пожаловать в UWU!')}</h2>
      <div class="grid five" style="margin-bottom:12px">${S.me.team.ids.map((id) => cardHtml(id, { noVerse: true })).join('')}</div>
      <div class="muted" style="margin-bottom:14px">${$t('Это твоя стартовая команда. Во вкладке «Крутки» ждут 10 бесплатных круток{0}. Побеждай на арене, качай Красоту и поднимайся по островам.', S.me.tickets.verse ? ` ${$t('и ещё {0} {1} баннера от друга', S.me.tickets.verse, pl(S.me.tickets.verse, 'крутка', 'крутки', 'круток'))}` : '')}</div>
      <div class="btns"><button class="btn" data-a="closeSheet">${$t('Позже')}</button><button class="btn primary" data-a="tab" data-t="gacha">${$t('К круткам')}</button></div>`);
  }
  // тихо: экран собирается заново, только если что-то на нём поменялось (render, «Тихая перерисовка»)
  setInterval(() => { if (!S.battle && !fx.isIdle() && !$('#overlay').innerHTML && (S.tab === 'gacha' || S.tab === 'arena')) render(false, true); }, 30000);
}
// Запуск сорвался чем-то ещё до первого экрана — экран ошибки с «Попробовать снова», а не вечная заставка; сама ошибка
// по-прежнему уходит в «Ошибки у игроков» (необработанный отказ ловит index.html)
boot().catch((e) => {
  try { if (!S.me) { $('#app').innerHTML = errScreen($t('Не получилось войти'), $t('Игра сейчас недоступна. Закрой её и открой снова через кнопку «Играть» в боте.'), false); fx.hideSplash(); } } catch {}
  throw e;
});
