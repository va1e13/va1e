// Акция-конструктор «Собери свою акцию» (10.12.2026). Хозяин игры прислал ролик-макет: «давай сделаем новую акцию такого
// формата только оформи красиво погень в нано банане про на анлимитед» — в акции четыре награды, каждая со своей ценой; нажал
// на награду — убрал её из акции, цена стала ниже; дешевле наименьшей цены акция не бывает.
// Набор STARS_PACKS с parts (config.js): игрок оставляет нужные части. Цена — сумма их цен, но не меньше min (деньгами — по
// курсу, config moneyOf); награды — сумма их наград. Выбор едет строкой — id частей через точку («m.i»): в запросе покупки
// (parts), в счёте Telegram (payload.s), в заказе за деньги (pay_orders.parts), в покупке (purchases.parts), в письме-подарке
// (reward.parts) и в отметке «куплено» (u.purchases.deals[id]).
// partsPack(набор, выбор) отдаёт набор «как будто из этих частей» — с ним работает весь прежний код: проверки, выдача,
// подарок, тексты, выгода и возврат (payments.js), заказ за деньги (money.js), письмо (mail.js). У набора без parts — он сам.
import { RARITY, moneyOf, plural } from '../config.js';
import { fail } from './user.js';

export const PART_SEP = '.';

// Какие части оставлены. sel — массив id или строка «m.i»; пусто (undefined, null, '') — все части. Возвращает id в порядке
// config. Чужой id, повтор, пустой список, не строка и не массив — отказ: цену считает сервер, выбор — только из своих частей
export function partIds(p, sel) {
  const all = p.parts.map((x) => x.id);
  if (sel === undefined || sel === null || sel === '') return all;
  const list = Array.isArray(sel) ? sel : typeof sel === 'string' ? sel.split(PART_SEP) : null;
  if (!list || !list.length || list.length > all.length || list.some((x) => typeof x !== 'string' || !all.includes(x)) || new Set(list).size !== list.length) {
    fail('Выбери, что оставить в акции');
  }
  return all.filter((id) => list.includes(id));
}

// Набор из оставленных частей: stars — сумма их цен, но не меньше p.min; rub и usd — по курсу из этой цены; искры, крутки,
// эссенция — суммой; тянки на выбор — если оставлена часть с ними. sel — выбор строкой (в покупку, счёт и заказ), whole — все
// части на месте. Остальное (id, name, deal, parts, min) — как у набора
export function partsPack(p, sel = null) {
  if (!p?.parts) return p;
  const ids = partIds(p, sel), parts = p.parts.filter((x) => ids.includes(x.id));
  const sum = (k) => parts.reduce((s, x) => s + (x[k] || 0), 0);
  const stars = Math.max(p.min || 0, sum('stars'));
  const pk = parts.find((x) => x.pick);
  const base = { ...p };
  delete base.pick; delete base.picks;
  return { ...base, stars, ...moneyOf(stars), iskry: sum('iskry'), ticketsVerse: sum('ticketsVerse'), essence: sum('essence'),
    ...(pk ? { pick: pk.pick, picks: pk.picks || 1 } : {}), sel: ids.join(PART_SEP), whole: ids.length === p.parts.length };
}

// Набор по сохранённому выбору (покупка, письмо, сообщение после оплаты): выбор, которого набор уже не знает (части в config
// поменяли), — набор целиком: возврат снимет не больше, чем есть у игрока, а текст назовёт всю акцию
export function partsPackSafe(p, sel) {
  try { return partsPack(p, sel); } catch { return partsPack(p, null); }
}

// Цены всех вариантов выбора — клиенту: он показывает цену, «по отдельности» и «выгоднее ×N» сразу, без запроса на каждое
// нажатие. { 'm.i': [звёзды, рубли, доллары] }; частей — не больше шести (63 варианта), иначе считать на лету
export function partsPrices(p) {
  const n = p.parts.length, out = {};
  for (let mask = 1; mask < (1 << n); mask++) {
    const e = partsPack(p, p.parts.filter((_, i) => mask & (1 << i)).map((x) => x.id));
    out[e.sel] = [e.stars, e.rub, e.usd];
  }
  return out;
}

// Что внутри — списком на языке lang: «2 Mythic на выбор, 100 000 искр, 250 круток баннера и 300 эссенции». Сразу на нужном
// языке: частей может быть любое число, и общий шаблон «{0}, {1} и {2}» в словаре сервера (server/i18n-en.js) ловил бы что
// угодно. Английскому игроку список уходит уже английским — словарь его не трогает (в нём нет кириллицы)
const NUM = { ru: (n) => Number(n).toLocaleString('ru-RU'), en: (n) => Number(n).toLocaleString('en-US') };
export function partsText(p, lang = 'ru') {
  const en = lang === 'en', f = NUM[en ? 'en' : 'ru'];
  const n = p.picks || 1, rl = p.pick ? RARITY[p.pick.rarity].label : '';
  const list = [
    !p.pick ? '' : en ? (n > 1 ? `${n} ${rl} waifus of your choice` : `a ${rl} of your choice`) : `${n > 1 ? `${n} ` : ''}${rl} на выбор`,
    !p.iskry ? '' : en ? `${f(p.iskry)} sparks` : `${f(p.iskry)} искр`,
    !p.ticketsVerse ? '' : en ? `${f(p.ticketsVerse)} banner pulls` : `${f(p.ticketsVerse)} круток баннера`,
    !p.essence ? '' : en ? `${f(p.essence)} essence` : `${f(p.essence)} эссенции`,
  ].filter(Boolean);
  if (list.length < 2) return list[0] || '';
  return `${list.slice(0, -1).join(', ')}${en ? ' and ' : ' и '}${list.at(-1)}`;
}

// «3 Mythic на выбор, 70 000 искр, 150 круток баннера, 200 эссенции и 25 вращений рулетки подарков» — списком того, что есть
// новогодние акции (14.12.2026, config.js STARS_PACKS с nySpins): payments.js dealText, письмо-подарок (mail.js)
export function nyDealText(p, lang = 'ru') {
  const en = lang === 'en', f = (n) => Number(n).toLocaleString(en ? 'en-US' : 'ru-RU');
  const base = partsText({ ...p, parts: undefined }, lang);
  const spins = en ? `${f(p.nySpins)} gift roulette ${p.nySpins === 1 ? 'spin' : 'spins'}` : `${f(p.nySpins)} ${plural(p.nySpins, 'вращение', 'вращения', 'вращений')} рулетки подарков`;
  if (!base) return spins;
  return `${base.replace(en ? ' and ' : ' и ', ', ')}${en ? ' and ' : ' и '}${spins}`;
}
// Коротко для админки (список покупок, текст возврата): «Mythic, искры»
export function partsLabel(p) {
  return [p.pick ? RARITY[p.pick.rarity].label : '', p.iskry ? 'искры' : '', p.ticketsVerse ? 'крутки' : '', p.essence ? 'эссенция' : ''].filter(Boolean).join(', ');
}
