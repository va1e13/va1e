// Наряды (14.12.2026, хозяин игры: «и в магазин еще добавим скины как планировали»). Каталог — SKINS в public/cosmetics.js
// (общий с клиентом), продажа — STARS_PACKS с полем skin в config.js (payments.js grantPack). Наряд — свой арт той же тянки,
// на силу не влияет. Купленные — u.profile.skins (навсегда), надетый — у карты: u.cards[id].skin. Надеть можно только на
// открытую тянку; купить — и заранее. Показ: бой, аватар, профиль, витрина — с нарядом (user.js unitOf и progress.js cardView
// отдают skin), крутки и сцены выпадения — обычный арт.

import { SKINS } from '../../public/cosmetics.js';
import { CARD } from '../cards.js';
import { fail } from './user.js';

export const hasSkin = (u, id) => !!u?.profile?.skins?.includes(id);

// выдать (покупка): повтор ничего не добавляет. u меняется, сохраняет вызывающий
export function grantSkin(u, id) {
  if (!Object.hasOwn(SKINS, id)) return null;
  const list = (u.profile.skins ||= []);
  if (!list.includes(id)) list.push(id);
  return id;
}

// снять при возврате звёзд: и из купленных, и с карты. Возвращает строки для текста возврата
export function revokeSkin(u, id) {
  const list = u.profile?.skins || [];
  if (!list.includes(id)) return [];
  u.profile.skins = list.filter((x) => x !== id);
  const e = u.cards?.[SKINS[id]?.card];
  if (e?.skin === id) delete e.skin;
  return [`наряд «${SKINS[id]?.name || id}» снят`];
}

// Надеть или снять (запрос skin/wear { card, skin }): skin — id наряда этой тянки, null или '' — обычный арт.
// Все поля запроса — чужие данные: только строки, только свои ключи каталога (Object.hasOwn)
export function wearSkin(u, body = {}) {
  const card = typeof body.card === 'string' && Object.hasOwn(CARD, body.card) ? body.card : null;
  const e = card ? u.cards[card] : null;
  if (!e?.u) fail('Эта тянка ещё не открыта');
  if (body.skin === null || body.skin === undefined || body.skin === '') {
    delete e.skin;
    return { card, skin: null };
  }
  const id = typeof body.skin === 'string' && Object.hasOwn(SKINS, body.skin) ? body.skin : null;
  if (!id || SKINS[id].card !== card) fail('У этой тянки нет такого наряда');
  if (!hasSkin(u, id)) fail('Этот наряд ещё не куплен');
  e.skin = id;
  return { card, skin: id };
}
