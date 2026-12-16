// Наряды (14.12.2026, хозяин игры: «и в магазин еще добавим скины как планировали»; в тот же день: «а наряды мы же под лавкой
// планировали»). Раздел магазина — по макету 10.12.2026 (E:\uwu-trial\shots\shop-skins-2026-12-10): второй, сразу под Лавкой, перед
// «Mythic дня»; в ряду разделов — кнопка «Наряды» с «+N» (новые наряды, пока полку не видели), «Mythic дня» там сокращается до «Mythic».
// Полка-вешалка в один ряд: золотая штанга, на ней плитки на плечиках — карта в наряде, название наряда, цена или «Надеть»; «новый» —
// пока полку не видели (localStorage uwuSkinSeen:<id игрока>), «тянки ещё нет» — купить можно и заранее; последняя плитка — «Все
// наряды ›». Листается вбок пальцем, на компьютере — колесом, перетаскиванием и стрелками (ряд sk-row в HS_ROWS app.js). Нажатие —
// окно примерки: «Обычный / Наряд», «Купить · N ⭐» или «Надеть / Снять», «Подарить», «Карточка тянки». «Все ›» — гардероб сеткой.
// В карточке тянки — ряд «Наряды» (cardRow: надеть, снять, купить). Сервер — server/game/skins.js (skin/wear), каталог — SKINS /
// SKIN_SETS в cosmetics.js, продажа — STARS_PACKS с полем skin (дарятся письмом). Обработчики — skin*, поля S — skinBase.
// Стили — блок SKINS14 в конце skin.css (классы sk-*; ряд в карточке тянки — ny-skins* блока NY14).
import { $t, locale } from '/i18n.js';
import { SKINS, SKIN_SETS } from '/cosmetics.js';

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const CHECK = svg('<path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>');
const LOCK = svg('<path fill="currentColor" d="M7 10V8a5 5 0 0 1 10 0v2h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10zm2 0h6V8a3 3 0 0 0-6 0z"/>');
const CLOCK = svg('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5v5l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>');
const CLOSE = svg('<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/>');

export function createSkins(ctx) {
  const { S, api, esc, cardHtml, openSheet, toast, haptic, priceBtn, HS_ARROWS, reopenCard, ICON } = ctx;
  const $ = (q) => document.querySelector(q);
  const ids = () => Object.keys(SKINS).filter((sid) => S.CARDS?.[SKINS[sid].card]);
  const mine = () => S.me?.profile?.skins || [];
  // товар наряда — из витрины магазина: себе (packs — только не купленные) или в подарок (gifts — все, пока продаются)
  const packOf = (sid) => S.shop?.packs?.find((p) => p.skin === sid) || S.shop?.gifts?.find((p) => p.skin === sid) || null;
  const onSale = () => ids().filter((sid) => packOf(sid));
  const has = () => onSale().length > 0;
  // новые — в продаже, не куплены и полку ещё не видели
  const seenKey = () => `uwuSkinSeen:${S.me?.id || 0}`;
  const seenList = () => { try { const a = JSON.parse(localStorage.getItem(seenKey()) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const newIds = () => { const s = seenList(), m = mine(); return onSale().filter((sid) => !m.includes(sid) && !s.includes(sid)); };
  function markSeen() {
    const was = seenList(), add = onSale().filter((sid) => !was.includes(sid));
    if (!add.length) return false;
    try { localStorage.setItem(seenKey(), JSON.stringify([...was, ...add].slice(-80))); } catch {}
    return true;
  }
  // до какого дня продаётся коллекция: «до 15.01» (продаётся до 15.01 00:00 МСК)
  const until = (set) => (set?.until ? new Date(set.until).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', timeZone: 'Europe/Moscow' }) : '');
  const state = (sid) => {
    const s = SKINS[sid], e = S.me?.cards?.[s.card];
    return { s, c: S.CARDS?.[s.card], p: packOf(sid), have: mine().includes(sid), open: !!e?.unlocked, worn: e?.skin === sid };
  };

  // плитка полки (rail — на плечиках у штанги; в гардеробе — без них)
  function tile(sid, { rail = true, fresh = [] } = {}) {
    const { s, c, p, have, open, worn } = state(sid);
    if (!c) return '';
    const isNew = fresh.includes(sid);
    const act = have
      ? (!open ? `<span class="sk-st">${$t('куплен')}</span>`
        : worn ? `<span class="sk-st on">${CHECK}${$t('надет')}</span>`
        : `<button class="btn sk-wear" data-a="skinWear" data-id="${esc(s.card)}" data-s="${esc(sid)}">${$t('Надеть')}</button>`)
      : p ? priceBtn(p) : `<span class="sk-st">${$t('не в продаже')}</span>`;
    return `<div class="sk-t${isNew ? ' new' : ''}${worn ? ' worn' : ''}" data-a="skinTry" data-id="${esc(sid)}" role="button" aria-label="${$t('Примерить: {0}', esc($t(s.name)))}">
      ${rail ? '<i class="sk-hook" aria-hidden="true"></i>' : ''}
      <div class="sk-c">${cardHtml(s.card, { preview: true, skin: sid })}${isNew ? `<span class="sk-new">${$t('новый')}</span>` : ''}${open ? '' : `<span class="sk-lock">${LOCK}${$t('тянки ещё нет')}</span>`}</div>
      <b class="sk-n">${esc($t(s.name))}</b>
      ${act}
    </div>`;
  }

  // раздел магазина: второй, сразу под Лавкой (shopPage в app.js). Нет нарядов в продаже — раздела нет (свои надеваются в карточке)
  function section() {
    const list = onSale();
    if (!list.length) return '';
    const fresh = newIds();
    const set = SKIN_SETS[SKINS[list[0]].set];
    const total = ids().filter((sid) => packOf(sid) || mine().includes(sid)).length;
    return `<div class="panel sk-shelf" id="sh-skins">
      <div class="sk-head"><h3>${$t('Наряды')}</h3>${set ? `<span class="sk-when">${CLOCK}<span>${$t('новогодние · до {0}', until(set))}</span></span>` : ''}<button class="sk-all" data-a="skinAll">${$t('Все')} ›</button></div>
      <div class="hs-wrap sk-wrap"><div class="sk-row">${list.map((sid) => tile(sid, { fresh })).join('')}<button class="sk-t sk-more" data-a="skinAll"><span class="sk-more-c"><b>${$t('Все наряды')}</b><small>${$t('{0} в гардеробе', total)}</small><em>${$t('смотреть')} ›</em></span></button></div>${HS_ARROWS}</div>
    </div>`;
  }

  // окно примерки: карта крупно в наряде или в обычном арте (переключатель), что это, купить / надеть, подарить, карточка тянки
  function tryOn(sid) {
    if (!Object.hasOwn(SKINS, sid)) return;
    const { s, c, p, have, open, worn } = state(sid);
    if (!c) return;
    const base = S.skinBase === sid;
    const r = S.roster?.rarity?.[c.rarity]?.label || '', v = S.VERSES?.[c.verse];
    const main = have
      ? (open ? (worn ? `<button class="btn block sk-try-b" data-a="skinWear" data-id="${esc(s.card)}" data-s="">${$t('Снять наряд')}</button>`
        : `<button class="btn primary ux-slash block sk-try-b" data-a="skinWear" data-id="${esc(s.card)}" data-s="${esc(sid)}"><span>${$t('Надеть')}</span></button>`)
        : `<div class="sk-try-note">${$t('Наряд твой — наденешь, когда откроешь тянку')}</div>`)
      : p ? `<button class="btn star-price block sk-try-b sk-buy" data-a="buyPack" data-id="${esc(p.id)}"><span>${$t('Купить')} · ${p.stars}</span>${ICON.star}</button>` : ''; // золотом — как ценники магазина
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${CLOSE}</button>
      <h2 class="sk-try-h">${$t('Примерка')}</h2>
      <div class="sk-try">
        <div class="sk-try-c">${cardHtml(s.card, base ? { big: true, preview: true, noSkin: true } : { big: true, preview: true, skin: sid })}</div>
        <div class="sk-tog" role="group" aria-label="${$t('Какой арт показать')}"><button class="${base ? 'on' : ''}" data-a="skinView" data-id="${esc(sid)}" data-v="base" aria-pressed="${base}">${$t('Обычный')}</button><button class="${base ? '' : 'on'}" data-a="skinView" data-id="${esc(sid)}" data-v="skin" aria-pressed="${!base}">${$t('Наряд')}</button></div>
        <small class="sk-try-k">${esc(r)} · ${esc(v?.name || '')}</small>
        <b class="sk-try-n">${esc(c.name)}</b>
        <em class="sk-try-s">${$t('наряд «{0}»', esc($t(s.name)))}</em>
        <p class="sk-try-p">${$t('Только внешний вид — сила та же. Наряд видят соперницы в бою, а ты — в коллекции, команде и карточке тянки.')}</p>
        ${main}
        <div class="sk-try-2">${p ? `<button class="btn" data-a="starGift" data-id="${esc(p.id)}">${$t('Подарить')}</button>` : ''}<button class="btn" data-a="card" data-id="${esc(s.card)}">${$t('Карточка тянки')}</button></div>
      </div>`);
    $('#overlay .sheet')?.classList.add('sk-try-sheet');
  }

  // гардероб: все наряды, что продаются или куплены, — сеткой
  function all() {
    markSeen();
    ctx.badgeSync?.();
    const list = ids().filter((sid) => packOf(sid) || mine().includes(sid));
    openSheet(`<button class="x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${CLOSE}</button>
      <h2 class="sk-all-h">${$t('Гардероб')}</h2>
      <p class="sk-all-sub">${$t('Наряд — свой арт тянки, на силу не влияет. Надеть — в её карточке или здесь.')}</p>
      <div class="sk-grid">${list.map((sid) => tile(sid, { rail: false })).join('')}</div>`);
  }

  // ряд «Наряды» в карточке тянки: обычный арт и наряды этой тянки — надеть, снять, купить
  function cardRow(id) {
    const list = ids().filter((sid) => SKINS[sid].card === id && (packOf(sid) || mine().includes(sid)));
    if (!list.length) return '';
    const e = S.me?.cards?.[id], worn = e?.skin || null;
    const t = (sid) => {
      const { s, p, have, open } = state(sid), on = worn === sid;
      const act = have ? (open ? `data-a="skinWear" data-id="${esc(id)}" data-s="${on ? '' : esc(sid)}"` : 'disabled') : p ? `data-a="skinTry" data-id="${esc(sid)}"` : 'disabled';
      return `<button class="ny-skin${on ? ' on' : ''}${have ? ' have' : ''}" ${act}>
        <span class="ny-skin-art"><img src="${s.sm}" alt="" width="400" height="585" loading="lazy" decoding="async"></span>
        <b>${esc($t(s.name))}</b><small>${on ? $t('надет · снять') : have ? (open ? $t('надеть') : $t('куплен — откроется с тянкой')) : p ? `${p.stars} ⭐` : $t('не в продаже')}</small></button>`;
    };
    const base = `<button class="ny-skin base${worn ? '' : ' on'}" ${worn && e?.unlocked ? `data-a="skinWear" data-id="${esc(id)}" data-s=""` : 'disabled'}><span class="ny-skin-art base"></span><b>${$t('Обычный арт')}</b><small>${worn ? $t('вернуть') : $t('сейчас')}</small></button>`;
    return `<div class="ny-skins"><div class="ny-skins-h"><b>${$t('Наряды')}</b><small>${$t('свой арт тянки — на силу не влияет')}</small></div><div class="ny-skins-row">${base}${list.map(t).join('')}</div></div>`;
  }

  async function wear(d) {
    const card = String(d.id || ''), skin = String(d.s || '');
    try { await api('skin/wear', { card, skin: skin || null }); } catch { return; }
    haptic('light');
    toast(skin ? $t('Наряд надет') : $t('Обычный арт вернулся'));
    // окно, из которого надели: примерка — она же, карточка тянки — она же; полка магазина пересоберётся сама
    if ($('#overlay .sheet.sk-try-sheet') && S.skinTryId) tryOn(S.skinTryId);
    else if ($('#overlay .sk-all-h')) all();
    else reopenCard?.(card);
    ctx.render?.(true);
  }

  const handlers = {
    skinTry: (d) => { S.skinTryId = d.id; S.skinBase = null; tryOn(d.id); },
    skinView: (d) => { S.skinBase = d.v === 'base' ? d.id : null; tryOn(d.id); },
    skinAll: () => all(),
    skinWear: (d) => wear(d),
  };
  return { has, section, newCount: () => newIds().length, markSeen, cardRow, handlers };
}
