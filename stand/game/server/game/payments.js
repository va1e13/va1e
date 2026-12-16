// Покупки за Telegram Stars. Выдача идемпотентна: один платёж — одна выдача.

import { STARS_PACKS, SUB, RARITY, GACHA, SEASON, SHOP, DAILY_BOX, TITLES, ITEMS, NEWYEAR, passReward, plural, nyActive, nyClock } from '../config.js';
import { EMOTE_PACKS, SKINS } from '../../public/cosmetics.js';
import { loadUser, saveUser, tx } from '../db.js';
import { GameError, fail, grant, subDaily } from './user.js';
import { ensureSeason, seasonId } from './season.js';
import { purchaseShare } from './referral.js';
import { supportLink } from './errors.js';
import { alert } from '../alerts.js'; // escHtml — свой, ниже в этом файле
import { milestone } from './analytics.js';
import { tr, botLang } from '../i18n.js';
import { sendPackGift, giftWaiting } from './mail.js';
import { brief, findPlayers } from './social.js';
import { TEXTS } from '../notify.js';
import { grantLooks, revokeLooks } from './looks.js';
import { addItem, randomItem, revokeItem, itemName } from './items.js'; // золотая вещь набора «Дары Тейвата» (04.12.2026)
import { VERSE } from '../cards.js';
import { partsPack, partsPackSafe, partsPrices, partsText, partsLabel, nyDealText } from './deal-parts.js'; // акция-конструктор (10.12.2026)
import { nyAddTickets, nyTakeTickets } from './newyear.js'; // новогодний ивент (14.12.2026): вращения рулетки подарков
import { grantSkin, revokeSkin, hasSkin } from './skins.js'; // наряды (14.12.2026)

export { subDaily }; // бонус «Блеска» за день — в user.js (20.11.2026), api.js берёт его отсюда, как раньше

// Сколько даёт предложение в искрах по ценам игры (17.11.2026, хозяин игры: «выдели в целом бонусы на всех подписках наборах и
// пропуске»): «Блеск» — искры и крутки за все дни (крутка — по цене крутки искрами) и с 25.11.2026 второй сундук дня (его
// среднее по весам DAILY_BOX; итог — до сотни: на карточке «≈»), премиум-пропуск — его линия наград за все
// уровни (осколки и тянки «на выбор» — по ценам Лавки, крутки — по цене крутки; эссенция и рамка не в счёт), стартовый — искры,
// тянка целиком и (с 25.11.2026) крутки баннера. Клиент сравнивает с самым выгодным набором: «выгоднее наборов ×N».
const pickValue = (pick) => (pick ? (pick.full ? RARITY[pick.rarity].unlock : pick.count || 1) * RARITY[pick.rarity].buy : 0);
// сундук дня в среднем: искры и крутки (по цене крутки) по весам DAILY_BOX — ≈ 143 искры
const boxValue = () => DAILY_BOX.reduce((s, r) => s + r.w * ((r.iskry || 0) + ((r.ticketsStd || 0) + (r.ticketsVerse || 0)) * GACHA.cost1), 0)
  / DAILY_BOX.reduce((s, r) => s + r.w, 0);
// самый выгодный набор искр — искр за звезду (с ним карточка сравнивает выгоду: «выгоднее наборов ×N», app.js bestRate)
const bestRate = () => Math.max(...STARS_PACKS.filter((x) => x.iskry && !x.once && !x.sub && !x.pass && !x.deal).map((x) => x.iskry / x.stars));
export function packValue(p) {
  if (p.sub) {
    return Math.round((SUB.dailyIskry * SUB.days + SUB.dailyStd * SUB.days * GACHA.cost1 + (SUB.boxes - 1) * SUB.days * boxValue()) / 100) * 100;
  }
  if (p.pass) {
    let v = 0;
    for (let tier = 1; tier <= SEASON.pass.tiers; tier++) {
      const r = passReward(tier, true);
      v += (r.iskry || 0) + ((r.ticketsVerse || 0) + (r.ticketsStd || 0)) * GACHA.cost1 + pickValue(r.pick);
    }
    return v;
  }
  // стартовый набор и набор акции недели (20.11.2026): искры, тянки целиком по цене Лавки (picks штук), крутки по цене
  // крутки, эссенция — по цене недельной эссенции в Лавке. «Дары Тейвата» (04.12.2026, хозяин игры: «включим цену вещи рамки и
  // всего остального оставя 6х») — ещё украшения и вещь: украшения — looksStars звёзд (цена такого же набора в «Сладкой тьме»)
  // по самому выгодному набору искр, вещь наугад — item.value (config.js). У наборов без этих полей — как раньше
  if (p.once || p.deal) return (p.iskry || 0) + pickValue(p.pick) * (p.picks || 1) + ((p.ticketsVerse || 0) + (p.ticketsStd || 0)) * GACHA.cost1
    + (p.essence || 0) * (SHOP.weeklyEssence.price / SHOP.weeklyEssence.n)
    + (p.looksStars ? Math.round(p.looksStars * bestRate()) : 0) + (p.item?.value || 0)
    + (p.nySpins || 0) * NEWYEAR.roulette.value; // новогодние акции (14.12.2026): вращения рулетки сверху
  return 0;
}

// Акция недели (20.11.2026, config.js STARS_PACKS — набор с deal: { from, to }): продаётся только в эти дни, одна на игрока
// (u.purchases.deals[id]); подарком — одна на получателя. Срок проверяется до оплаты (packsView, checkPack, checkGift):
// оплата, начатая до конца акции, выдаётся и после него (grantPack, grantGift, выдача заказа за деньги — без срока).
// Стенд (tools/dev.js, DEV=1, 26.11.2026): DEAL_PREVIEW=<id набора> в окружении — акция видна и продаётся уже сейчас, до своего
// начала (посмотреть следующую акцию на стенде, пока идёт прежняя); у игроков DEV нет — переменная ничего не меняет
const dealPreview = (p) => process.env.DEV === '1' && !!p?.id && process.env.DEAL_PREVIEW === p.id;
// новогодние акции (ny-…) — по часам ивента (config.js nyClock: на стенде NY_PREVIEW показывает главу заранее)
const dealClock = (p, now) => (p.id?.startsWith('ny-') ? nyClock(now) : now);
export const dealOn = (p, now = Date.now()) => !!p?.deal && (dealClock(p, now) >= p.deal.from || dealPreview(p)) && dealClock(p, now) < p.deal.to;
// разовый набор у игрока уже есть: стартовый (once) или набор акции (deal)
// наряд (skin, 14.12.2026) — тоже один раз: уже куплен — в магазине его нет
export const hasPack = (u, p) => (p?.once ? !!u?.purchases?.starter : p?.deal ? !!u?.purchases?.deals?.[p.id] : p?.skin ? hasSkin(u, p.skin) : false);
// Акции для значка «+N» на вкладке «Магазин» (04.12.2026, хозяин игры: «сделай еще что после новой акции в магазине тут
// значок был +1 до того момента пока не просмотрит»): какие идут сейчас и ещё не у игрока (своя покупка или забранный
// подарок — hasPack). Видел ли игрок карточку акции, помнит клиент (app.js dealsNew, localStorage uwuDealSeen:<id>)
export const dealsOn = (u, now = Date.now()) => STARS_PACKS.filter((p) => dealOn(p, now) && !hasPack(u, p)).map((p) => p.id);
// у разовых наборов и пропуска — метка «идёт оплата» (holdPack): два счёта или заказа разом не пройдут
export const holdKind = (p) => !!(p?.once || p?.deal || p?.pass || p?.skin);

// db — если передан, стартовый набор и премиум-пропуск, которые ждут игрока подарком в почте, себе уже не купить
// (подарок за звёзды, ниже): иначе вышло бы два набора, а премиум — оплачен дважды
export function packsView(u, now = Date.now(), db = null) {
  return STARS_PACKS.filter((p) => {
    if (p.once) return !u.purchases.starter && (!p.firstDays || now - u.createdAt < p.firstDays * 86400e3) && !(db && giftWaiting(db, u.id, p.id, now));
    if (p.pass) return !u.season?.premium && !(db && giftWaiting(db, u.id, p.id, now));
    if (p.deal) return dealOn(p, now) && !hasPack(u, p) && !(db && giftWaiting(db, u.id, p.id, now));
    // новогодний ивент (14.12.2026): вращения рулетки — всё время ивента, наряды — пока ивент идёт и наряда нет
    if (p.nyTickets) return nyActive(now);
    if (p.skin) return nyActive(now) && !hasPack(u, p);
    return true;
  }).map((p) => ({ id: p.id, stars: p.stars, iskry: p.iskry, pick: p.pick || null,
    double: !p.once && !p.sub && !p.pass && !p.deal && !p.nyTickets && !p.skin && !u.purchases.first.includes(p.id), starter: !!p.once, autoBattle: !!p.autoBattle,
    sub: !!p.sub, pass: !!p.pass, subUntil: p.sub ? u.sub?.until || null : undefined, value: packValue(p) || undefined,
    ...starterView(p), ...dealView(p), ...nyView(p),
    rub: p.rub, usd: p.usd })); // цена деньгами (game/money.js): рубли — ЮKassa или lava.top, доллары — lava.top
}
// набор акции для клиента: название, крутки, до когда идёт акция; looks — украшения акции «Сладкая тьма» (26.11.2026,
// game/looks.js): клиент рисует их плитками на карточке
const dealView = (p) => (p.deal ? { name: p.name, ticketsVerse: p.ticketsVerse || 0, essence: p.essence || 0, picks: p.picks || 1, deal: { to: p.deal.to },
  ...(p.looks ? { looks: p.looks } : {}), ...(p.exclusive ? { exclusive: true } : {}), // exclusive — плашка «больше не вернётся»
  ...(p.item ? { item: { q: p.item.q } } : {}), // вещь наугад («Дары Тейвата», 04.12.2026): клиенту — только качество, вид выпадет при оплате
  ...(p.parts ? buildView(p) : {}) } : {});
// Акция-конструктор для клиента (10.12.2026, game/deal-parts.js): части с ценой и наградой каждой (value — выгода части по
// ценам игры, как у набора из неё одной), наименьшая цена и цена каждого варианта выбора (prices: звёзды, рубли, доллары) —
// клиент показывает цену, «по отдельности» и «выгоднее ×N» сразу, без запроса на каждое нажатие
const buildView = (p) => ({ min: p.min || 0, prices: partsPrices(p),
  parts: p.parts.map((x) => ({ id: x.id, stars: x.stars, value: packValue(partsPack(p, [x.id])), iskry: x.iskry || 0, ticketsVerse: x.ticketsVerse || 0,
    essence: x.essence || 0, ...(x.pick ? { pick: x.pick, picks: x.picks || 1 } : {}) })) });
// новогодний ивент (14.12.2026): name — название (переводит словарь), art — общая картинка недельных акций, nySpins — вращения
// рулетки сверху акции, nyTickets — набор вращений, skin — наряд
const nyView = (p) => ({ ...(p.art ? { art: p.art } : {}), ...(p.nySpins ? { nySpins: p.nySpins } : {}),
  ...(p.nyTickets ? { name: p.name, nyTickets: p.nyTickets } : {}), ...(p.skin ? { name: p.name, skin: p.skin } : {}) });
// стартовый набор для клиента: крутки баннера (25.11.2026) — фишка на карточке, строка в окне «Подарить?» и «Не хватает искр»
const starterView = (p) => (p.once && p.ticketsVerse ? { ticketsVerse: p.ticketsVerse } : {});

// sel — у акции-конструктора: какие части оставлены (deal-parts.js). Возвращает набор из них — с его ценой и наградами
// работает всё дальше (счёт, заказ, выдача); у остальных наборов — сам набор, sel не смотрится
export function checkPack(u, packId, now = Date.now(), db = null, sel = null) {
  const pk = STARS_PACKS.find((x) => x.id === packId);
  if (pk?.deal && !dealOn(pk, now)) fail('Акция уже закончилась');
  const p = packsView(u, now, db).find((x) => x.id === packId);
  if (!p) fail('Этот набор недоступен');
  return partsPack(pk, sel);
}

// ---------- подарки за звёзды (20.11.2026, хозяин игры: «давай добавим и оформим функцию в магазин чтобы можно было
// дарить все что продается за звезды другим пользователям и чтобы им это приходило на почту после покупки») ----------
// Подарить можно любой товар STARS_PACKS по той же цене. Счёт — тот же счёт Stars, в payload ещё получатель: { u, p, g }.
// Кому можно (giftBlock): игрок есть и это не сам покупатель; стартовый набор — если у получателя его нет и он не ждёт
// в почте; премиум-пропуск — если у получателя нет премиума этого сезона и пропуск не ждёт в почте; «Блеск» и искры —
// всегда («Блеск» в подарок — разовая оплата, а не подписка: прибавляет получателю SUB.days дней, продлевать за другого
// Telegram не будет). Проверки — при выписке счёта и заново перед списанием (pre_checkout); у разового набора и
// пропуска метка «идёт оплата» ставится получателю (holdPack): его собственная покупка и чужой подарок того же набора
// разом не пройдут. После оплаты (grantGift) — письмо получателю «Подарок от <ник>» (mail.js sendPackGift: в награде
// gift, pack и содержимое набора), забирает он сам; письмо не сгорает. Покупателю — сообщение бота, получателю —
// уведомление бота (вид sgift), в purchases и transactions — gift_to (кому подарено).
// ×2 первой покупки — только себе: подарок даёт набор без удвоения и не тратит удвоение ни у дарителя, ни у получателя
// (иначе «первую покупку» одного игрока можно было бы переложить на другого, а покупатель узнавал бы, что получатель
// уже покупал). Возврат звёзд за подарок (revokePurchase): письмо не забрано — отзывается; забрано — у получателя
// снимается то же, что сняли бы с покупателя за свою покупку (искры набора — не ниже нуля, «Блеск» −SUB.days дней,
// премиум, стартовый набор вместе с невыбранной тянкой).
export const premiumNow = (u, now = Date.now()) => !!u?.season?.premium && u.season.id === seasonId(now);

// что получатель найдёт в письме: искры набора без ×2, тянка набора на выбор, автобой (starter), дни «Блеска», премиум.
// Вещь наугад («Дары Тейвата», 04.12.2026: item у набора) выпадает при оплате подарка — в письме уже { kind, q }: письмо
// называет её, а возврат звёзд снимает именно её (revokeGift). rnd — для тестов
export function giftReward(p, rnd = Math.random) {
  const r = { gift: true, pack: p.id };
  if (p.sub) r.subDays = SUB.days;
  else if (p.pass) r.pass = true;
  else {
    if (p.iskry) r.iskry = p.iskry;
    // тянки только одного верса (акция «Дары Тейвата», 03.12.2026: pick.verse) — и в подарке только из него (mail.js grantMail)
    if (p.pick) r.pick = { rarity: p.pick.rarity, n: p.picks || 1, ...(p.pick.verse ? { verse: p.pick.verse } : {}) };
    if (p.once) r.starter = true;
    if (p.ticketsVerse) r.ticketsVerse = p.ticketsVerse;
    if (p.essence) r.essence = p.essence;
    if (p.looks) r.looks = p.looks; // украшения акции (game/looks.js) — выдаются, когда получатель забрал письмо
    if (p.item) r.item = randomItem(p.item.q, rnd); // mail.js grantMail кладёт её через addItem
    if (p.deal) r.deal = true; // забрал — набор акции у получателя есть (mail.js grantMail)
    if (p.nySpins) r.nySpins = p.nySpins; // новогодняя акция (14.12.2026): вращения рулетки — получателю
    if (p.nyTickets) r.nySpins = p.nyTickets; // вращения рулетки в подарок — так же, письмом
    if (p.skin) r.skin = p.skin; // наряд в подарок (mail.js grantMail → skins.js grantSkin)
    if (p.sel) r.parts = p.sel; // акция-конструктор (10.12.2026): какие части подарены — в отметку «куплено» получателя
  }
  return r;
}

// Почему этот набор нельзя подарить игроку to (null — можно). to — запись игрока из базы.
export function giftBlock(db, buyerId, to, p, now = Date.now()) {
  if (!to) return 'Игрок не найден';
  if (to.id === buyerId) return 'Себе подарок не отправить — купи в магазине';
  if (p.once && (to.purchases?.starter || giftWaiting(db, to.id, p.id, now))) return 'У этого игрока уже есть стартовый набор';
  if (p.pass && (premiumNow(to, now) || giftWaiting(db, to.id, p.id, now))) return 'У этого игрока уже есть премиум-пропуск этого сезона';
  if (p.deal && (hasPack(to, p) || giftWaiting(db, to.id, p.id, now))) return `У этого игрока уже есть «${p.name}»`;
  if (p.skin && (hasSkin(to, p.skin) || giftWaiting(db, to.id, p.id, now))) return 'У этого игрока уже есть этот наряд';
  return null;
}

// id получателя из запроса или счёта — только число или строка из цифр (массив [id] Number() тоже превратил бы в число)
const recipientId = (v) => (typeof v === 'number' || (typeof v === 'string' && /^\d{1,15}$/.test(v)) ? Number(v) : NaN);
export function checkGift(db, buyer, packId, toId, now = Date.now(), sel = null) {
  const p = STARS_PACKS.find((x) => x.id === packId) || fail('Этот набор недоступен');
  if (p.deal && !dealOn(p, now)) fail('Акция уже закончилась');
  const id = recipientId(toId);
  const to = Number.isSafeInteger(id) && id > 0 ? loadUser(db, id) : null;
  const why = giftBlock(db, buyer.id, to, p, now);
  if (why) fail(why);
  return { p: partsPack(p, sel), to }; // акция-конструктор — набор из оставленных частей (deal-parts.js)
}

// Витрина подарков для магазина: все товары за звёзды (и те, что себе уже не купить); mine — у самого игрока этот
// разовый набор или пропуск уже есть (have) или ждёт подарком в почте (mail): такой товар в магазине — только «Подарить»
export function giftPacksView(db, u, now = Date.now()) {
  return STARS_PACKS.filter((p) => (!p.deal || dealOn(p, now)) && (!(p.nyTickets || p.skin) || nyActive(now))).map((p) => {
    const mine = !holdKind(p) ? undefined
      : (p.pass ? premiumNow(u, now) : hasPack(u, p)) ? 'have' : giftWaiting(db, u.id, p.id, now) ? 'mail' : undefined; // наряд — тоже
    return { id: p.id, stars: p.stars, iskry: p.iskry || 0, pick: p.pick || null, starter: !!p.once, autoBattle: !!p.autoBattle,
      sub: !!p.sub, pass: !!p.pass, days: p.sub ? SUB.days : undefined, value: packValue(p) || undefined, mine, ...starterView(p), ...dealView(p), ...nyView(p), rub: p.rub, usd: p.usd };
  });
}

// Кому подарить (запрос gift/who): без q — друзья и участники своей гильдии (guildOn — гильдии игроку открыты), с q —
// поиск по id, @нику в Telegram или нику в игре (social.js findPlayers, общий с «Кого позвать» в гильдию). У каждого — why,
// если этот набор ему не подарить.
export function giftWho(db, u, body, now = Date.now(), guildOn = true) {
  const p = STARS_PACKS.find((x) => x.id === body?.pack) || fail('Этот набор недоступен');
  const row = (t) => ({ ...brief(t), why: giftBlock(db, u.id, t, p, now) || undefined });
  const q = typeof body?.q === 'string' ? body.q.trim().slice(0, 40) : '';
  if (q) return { q, list: findPlayers(db, q).map(row) };
  const byLast = (a, b) => (b.lastSeen || 0) - (a.lastSeen || 0);
  const friendIds = db.prepare('SELECT b FROM friends WHERE a = ?').all(u.id).map((r) => r.b);
  const friends = friendIds.map((id) => loadUser(db, id)).filter(Boolean).sort(byLast);
  const guild = !guildOn ? [] : db.prepare(`SELECT user_id FROM guild_members WHERE guild_id = (SELECT guild_id FROM guild_members WHERE user_id = ?)
    AND user_id != ?`).all(u.id, u.id).map((r) => r.user_id).filter((id) => !friendIds.includes(id)).map((id) => loadUser(db, id)).filter(Boolean).sort(byLast);
  return { friends: friends.map(row), guild: guild.map(row) };
}

// Зачисление подарка: покупка покупателя (звёзды — его, ×2 нет), письмо получателю, журнал. Один платёж — одно письмо.
// money — оплата деньгами (game/money.js, 20.11.2026): { provider, amount, currency, test } — звёзд в покупке нет (stars 0,
// me.paid не растёт: клиент ждёт такой заказ по его номеру), сумма и валюта — в purchases и transactions
// sel — акция-конструктор: какие части оставил покупатель (в письме и в покупке — только они)
export function grantGift(db, userId, packId, toId, chargeId, now = Date.now(), money = null, sel = null) {
  if (db.prepare('SELECT 1 FROM purchases WHERE charge_id = ?').get(chargeId)) return { duplicate: true };
  const u = loadUser(db, userId);
  if (!u) throw new Error('Покупатель не найден: ' + userId);
  const to = loadUser(db, recipientId(toId));
  if (!to) throw new Error('Получатель подарка не найден: ' + toId);
  const p0 = STARS_PACKS.find((x) => x.id === packId);
  if (!p0) throw new Error('Неизвестный набор: ' + packId);
  const p = partsPack(p0, sel);
  const dev = String(chargeId).startsWith('dev-') || !!money?.test;
  if (!dev) milestone(db, userId, 'pay', now); // аналитика: первая настоящая покупка — у того, кто платил
  const stars = money ? 0 : p.stars;
  u.purchases.totalStars += stars; // me.paid покупателя: клиент ждёт его после оплаты звёздами
  (u.purchases.gifts ||= { n: 0 }).n += 1;
  saveUser(db, u);
  if (to.purchases?.hold?.[p.id]) { delete to.purchases.hold[p.id]; saveUser(db, to); } // оплата дошла — метка получателя не нужна
  const reward = giftReward(p);
  const mail = sendPackGift(db, u, to, p, reward, now);
  db.prepare('INSERT INTO purchases (charge_id, user_id, pack, stars, created_at, iskry, gift_to, gift_mail, provider, amount, currency, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(chargeId, userId, packId, stars, now, reward.iskry || 0, to.id, mail, money?.provider || null, money?.amount ?? null, money?.currency || null, p.sel || null);
  logTransaction(db, { userId, service: packId, date: now, kind: dev ? 'test' : 'payment', stars, chargeId, giftTo: to.id,
    amount: money?.amount ?? null, currency: money?.currency || null,
    details: { gift: { to: to.id, nick: to.nick, mail }, reward, ...(money ? { provider: money.provider } : {}) } });
  purchaseShare(db, u, reward.iskry || p.stars * 10); // доля пригласившего — у того, кто платил, как за свою покупку без ×2
  return { gift: true, pack: p.id, to: { id: to.id, nick: to.nick }, mail, buyer: u.nick, ...(p.sel ? { parts: p.sel } : {}) };
}

// Что подарено — для сообщений бота (в винительном: «дарит тебе …»)
export function giftWhat(packId) {
  const p = STARS_PACKS.find((x) => x.id === packId);
  if (!p) return '';
  if (p.sub) return `«Блеск» на ${SUB.days} дней`; // SUB.days — 30: срок подписки Telegram
  if (p.pass) return 'премиум-пропуск сезона';
  if (p.once) return 'стартовый набор';
  if (p.deal) return `«${p.name}»`;
  if (p.nyTickets) return `${p.nyTickets} ${plural(p.nyTickets, 'вращение', 'вращения', 'вращений')} рулетки подарков`; // 14.12.2026
  if (p.skin) return `наряд «${SKINS[p.skin]?.name || p.skin}»`;
  return `${num(p.iskry)} ${plural(p.iskry, 'искру', 'искры', 'искр')}`;
}

// chargeId — telegram_payment_charge_id; для тестовой покупки — «dev-…»; за деньги — «yk:<платёж>» / «lava:<контракт>».
// subUntil — до когда оплачена подписка (Telegram присылает subscription_expiration_date).
// renewal — продление подписки (в журнал транзакций — вид renewal).
// money — оплата деньгами (game/money.js, 20.11.2026): { provider, amount, currency, test }. Выдача та же (×2 первой
// покупки — тоже), «Блеск» — те же SUB.days дней сверх оплаченных; звёзд в покупке нет (stars 0), сумма — в amount.
// sel — акция-конструктор (10.12.2026, deal-parts.js): какие части оставил игрок — выдаются и записываются только они
// (purchases.parts, отметка «куплено» u.purchases.deals[id], got.parts — в журнал и сообщение бота)
export function grantPack(db, userId, packId, chargeId, now = Date.now(), subUntil = null, renewal = false, money = null, sel = null) {
  if (db.prepare('SELECT 1 FROM purchases WHERE charge_id = ?').get(chargeId)) return { duplicate: true };
  const u = loadUser(db, userId);
  if (!u) throw new Error('Покупатель не найден: ' + userId);
  const dev = String(chargeId).startsWith('dev-') || !!money?.test;
  if (!dev) milestone(db, userId, 'pay', now); // аналитика: первая настоящая покупка
  const p0 = STARS_PACKS.find((x) => x.id === packId);
  if (!p0) throw new Error('Неизвестный набор: ' + packId);
  const p = partsPack(p0, sel);
  let iskry = p.iskry;
  let got;
  if (p.sub) {
    // Каждая оплата — ещё SUB.days дней сверх уже оплаченных. Раньше срок брался из Telegram как есть (30 дней от этой
    // оплаты): «Продлить» при активном «Блеске» заводит вторую подписку, и оплаченный остаток первой сгорал — за 300
    // звёзд игрок получал +10 дней вместо +30, а списаний в месяц становилось два (11.11.2026).
    const base = Math.max(now, u.sub?.until || 0);
    u.sub = { ...(u.sub || {}), until: Math.max(subUntil || 0, base + SUB.days * 86400e3) };
    got = { sub: u.sub.until, ...(subDaily(u, now) || {}) };
    iskry = 0;
  } else if (p.pass) {
    ensureSeason(db, u, now);
    u.season.premium = true;
    got = { pass: true };
  } else if (p.nyTickets) { // вращения рулетки подарков (новогодний ивент, 14.12.2026): копятся у игрока, ×2 нет
    got = { nyTickets: nyAddTickets(u, p.nyTickets, now) };
    iskry = 0;
  } else if (p.skin) { // наряд (14.12.2026): навсегда, надеть — в карточке тянки
    got = { skin: grantSkin(u, p.skin) };
    iskry = 0;
  } else {
    if (!p.once && !p.deal && !u.purchases.first.includes(p.id)) { iskry *= 2; u.purchases.first.push(p.id); }
    if (p.once) u.purchases.starter = true;
    if (p.deal) (u.purchases.deals ||= {})[p.id] = p.sel || true; // набор акции — один на игрока (у акции-конструктора — какие части)
    got = grant(u, { iskry, ticketsVerse: p.ticketsVerse, ticketsStd: p.ticketsStd, essence: p.essence }, `buy-${p.id}`);
    if (p.pick) got.picks = grant(u, { pick: p.pick }, `buy-${p.id}`, p.picks || 1).picks; // тянок на выбор — picks штук
    if (p.looks) got.looks = grantLooks(u, p.looks); // украшения акции «Сладкая тьма» (26.11.2026) — навсегда
    // вещь наугад («Дары Тейвата», 04.12.2026: «1 случайную золотую вещь для тянки»): вид — любой поровну, качество — item.q;
    // got.items уходит в details журнала — по нему возврат снимет именно её (itemGiven)
    if (p.item) { const it = randomItem(p.item.q); addItem(u, it.kind, it.q, 1); got.items = [it]; }
    if (p.sel) got.parts = p.sel;
    if (p.nySpins) got.nySpins = nyAddTickets(u, p.nySpins, now); // новогодняя акция: вращения рулетки сверху
  }
  const stars = money ? 0 : p.stars;
  u.purchases.totalStars += stars;
  if (u.purchases.hold) delete u.purchases.hold[p.id]; // оплата дошла — метка «идёт оплата» больше не нужна (holdPack)
  saveUser(db, u);
  // iskry — сколько искр дала покупка (первая — вдвое): столько снимет возврат звёзд
  db.prepare('INSERT INTO purchases (charge_id, user_id, pack, stars, created_at, iskry, provider, amount, currency, parts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(chargeId, userId, packId, stars, now, iskry, money?.provider || null, money?.amount ?? null, money?.currency || null, p.sel || null);
  logTransaction(db, { userId, service: packId, date: now, kind: dev ? 'test' : renewal ? 'renewal' : 'payment',
    stars, chargeId, amount: money?.amount ?? null, currency: money?.currency || null, details: money ? { ...got, provider: money.provider } : got });
  purchaseShare(db, u, iskry || p.stars * 10); // за подписку и пропуск — как за искры по курсу
  return got;
}

// ---------- бот: оплата, подтверждение, возврат (09.11.2026) ----------
// Вебхук (index.js handleUpdate) отдаёт сюда обновления; true — обновление про оплату, дальше его не разбирать.
//  • pre_checkout_query — последняя проверка перед списанием: платит тот, для кого счёт, и набор ему ещё доступен
//    (checkPack): два открытых счёта на стартовый набор или премиум-пропуск не дадут купить его дважды;
//  • successful_payment — зачисление (grantPack, один платёж — одна выдача) и сообщение в чат, что пришло;
//  • refunded_payment — звёзды вернули мимо админки: снимаем выданное, как при возврате из админки.
// Разовый набор и пропуск: пока оплата по одному счёту не дошла, второй такой же счёт не подтверждаем. Раньше два
// открытых счёта, оплаченные почти разом, проходили оба: «уже куплено» видно только после зачисления — стартовый набор
// покупался дважды, а за второй пропуск звёзды уходили впустую (11.11.2026). Метка живёт HOLD_MS — зачисление после
// подтверждения приходит за секунды; оплата всё-таки не прошла — через две минуты набор снова можно оплатить.
// Тот же запрос, присланный Telegram повторно, — снова «да».
// ms — сколько держать метку: заказ за деньги (game/money.js) держит её, пока ждёт оплату (PAY.waitMinutes), а не две
// минуты: СБП и карта с 3-D Secure идут минутами. Чужая метка живёт столько, сколько ей дали при постановке (h.ms).
const HOLD_MS = 2 * 60e3;
export function holdPack(db, u, packId, queryId, now, ms = HOLD_MS) {
  const hold = (u.purchases.hold ||= {});
  const h = hold[packId];
  if (h && h.q !== queryId && now - h.at < (h.ms || HOLD_MS)) fail('Оплата этого набора уже идёт — попробуй через пару минут');
  hold[packId] = ms === HOLD_MS ? { q: queryId, at: now } : { q: queryId, at: now, ms };
  saveUser(db, u);
}
// снять свою метку «идёт оплата» (заказ за деньги не прошёл или отменён): чужую (другой заказ, счёт Stars) не трогаем
export function releaseHold(db, userId, packId, queryId) {
  const u = loadUser(db, userId);
  if (!u?.purchases?.hold?.[packId] || u.purchases.hold[packId].q !== queryId) return;
  delete u.purchases.hold[packId];
  saveUser(db, u);
}

// notify — уведомления бота (notify.js makeNotifier; index.js передаёт свой): получателю подарка — «тебе подарок»
export async function handlePaymentUpdate(db, update, bot, now = Date.now(), { notify = null } = {}) {
  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    let error = 'Набор недоступен';
    let p = null, u = null;
    try {
      p = JSON.parse(q.invoice_payload);
      tx(db, () => {
        u = p && p.u === q.from.id ? loadUser(db, p.u) : null;
        if (!u) return;
        // подарок (g — кому): получатель есть, не сам покупатель, набор ему ещё можно подарить (checkGift); метка «идёт
        // оплата» разового набора и пропуска — у получателя. Своя покупка: набор ещё доступен (и не ждёт подарком в почте)
        // акция-конструктор: в счёте ещё выбор частей (s) — цена счёта сверяется с ценой этого выбора
        const gift = p.g !== undefined ? checkGift(db, u, p.p, p.g, now, p.s) : null;
        const pk = gift ? gift.p : checkPack(u, p.p, now, db, p.s);
        // цена в счёте — та, по которой набор продаётся сейчас: счёт, выписанный до смены цены, не оплатить
        if (q.total_amount !== undefined && q.total_amount !== pk.stars) fail('Цена набора изменилась — открой магазин заново');
        if (holdKind(pk)) holdPack(db, gift ? gift.to : u, pk.id, q.id, now);
        error = null;
      });
    } catch (e) { if (e instanceof GameError) error = e.message; }
    await bot('answerPreCheckoutQuery', error ? { pre_checkout_query_id: q.id, ok: false, error_message: tr(error, botLang(u, q.from?.language_code)) } : { pre_checkout_query_id: q.id, ok: true });
    // отказ в оплате — владельцу (alerts.js; подряд — одним сообщением раз в 10 минут)
    if (error) alert('pay:reject', `💳 <b>Отказ при оплате</b>: ${escHtml(error)}\n${escHtml(u?.nick || 'игрок')} (id ${q.from.id}) · ${escHtml(p?.p ? serviceLabel(p.p) : 'набор не разобран')}${p?.g !== undefined ? ` · подарок игроку id ${escHtml(String(p.g))}` : ''} · ${q.total_amount ?? '?'} ⭐`, { every: 10 * 60e3 });
    return true;
  }
  const msg = update.message;
  if (msg?.successful_payment) {
    const sp = msg.successful_payment;
    const until = sp.subscription_expiration_date ? sp.subscription_expiration_date * 1000 : null;
    const renewal = !!sp.is_recurring && !sp.is_first_recurring;
    let p = null, got;
    try {
      // разбор счёта — тоже здесь: непонятное содержимое раньше роняло разбор вебхука, и владелец получал общую
      // «ошибку сервера» без номера платежа вместо «звёзды списаны, а покупка не зачислилась»
      p = JSON.parse(sp.invoice_payload);
      got = tx(db, () => (p.g !== undefined ? grantGift(db, p.u, p.p, p.g, sp.telegram_payment_charge_id, now, null, p.s)
        : grantPack(db, p.u, p.p, sp.telegram_payment_charge_id, now, until, renewal, null, p.s)));
    } catch (e) {
      // звёзды списаны, а выдача упала — владельцу сразу: выдать вручную или вернуть звёзды в админке
      console.error('оплата не зачислилась:', e);
      alert(`pay:fail:${sp.telegram_payment_charge_id}`, `🛑 <b>Звёзды списаны, а покупка не зачислилась</b>\nигрок id ${p?.u ?? msg.from?.id ?? '?'} · ${escHtml(serviceLabel(p?.p))}${p?.g !== undefined ? ` · подарок игроку id ${escHtml(String(p.g))}` : ''} · ${sp.total_amount ?? '?'} ⭐\n`
        + `платёж <code>${escHtml(sp.telegram_payment_charge_id)}</code>\n${escHtml(String(e?.message || e).slice(0, 300))}\nВыдай вручную или верни звёзды в админке.`, { every: 0 });
      return true;
    }
    if (!got.duplicate) {
      // «продлён» — только продление (renewal): первую оплату подписки Telegram тоже присылает с is_recurring (и с
      // is_first_recurring) — до 25.11.2026 новый подписчик получал «„Блеск“ продлён до …» вместо того, что он даёт
      const lang = botLang(loadUser(db, p.u), msg.from?.language_code);
      const text = got.gift ? giftPaidText(got) : paidText(p.p, got, renewal, lang);
      await bot('sendMessage', { chat_id: msg.chat.id, text: tr(text, lang) }).catch(() => {});
      if (got.gift) giftNotice(notify, got, now);
    }
    return true;
  }
  if (msg?.refunded_payment) {
    // звёзды вернули мимо админки (или это отголосок возврата из неё) — снимаем выданное, если ещё не сняли
    const row = tx(db, () => {
      const r = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(msg.refunded_payment.telegram_payment_charge_id);
      if (r && !r.refunded_at) { revokePurchase(db, r, now, 'telegram'); return r; }
      return null;
    });
    if (row) alert(`pay:refund:${row.charge_id}`, `↩️ <b>Telegram вернул звёзды мимо админки</b>\nигрок id ${row.user_id} · ${escHtml(packLabel(row))} · ${row.stars} ⭐ — выданное снято`, { every: 0 });
    return true;
  }
  return false;
}

const num = (n) => Number(n).toLocaleString('ru-RU');
const day = (t) => new Date(t).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' });
// lang — язык сообщения: у акции-конструктора список купленного собирается сразу на нём (deal-parts.js partsText)
function paidText(packId, got, renewal, lang = 'ru') {
  const p0 = STARS_PACKS.find((x) => x.id === packId);
  const p = p0?.parts ? partsPackSafe(p0, got?.parts) : p0; // акция-конструктор: что куплено — из частей покупки
  // крутки в день — числом (25.11.2026: их стало 2, было «и крутка»)
  if (p?.sub) return renewal ? `«Блеск» продлён до ${day(got.sub)}.` : `Готово: «Блеск» до ${day(got.sub)} — каждый день ${num(SUB.dailyIskry)} искр и ${SUB.dailyStd} ${plural(SUB.dailyStd, 'крутка', 'крутки', 'круток')}. Отменить можно в Telegram в любой момент.`;
  if (p?.pass) return 'Готово: премиум-пропуск сезона открыт. Награды — в окне сезона.';
  // новогодний ивент (14.12.2026): вращения рулетки, наряд, акции с вращениями сверху
  if (p?.nyTickets) return `Готово: ${p.nyTickets} ${plural(p.nyTickets, 'вращение', 'вращения', 'вращений')} рулетки подарков. Крути в окне ивента.`;
  if (p?.skin) return `Готово: наряд «${SKINS[p.skin]?.name || p.skin}». Надень его в карточке тянки.`;
  if (p?.deal && p.nySpins) return p.pick ? `Готово: «${p.name}» — ${dealText(p, lang)}. Тянок выбери в игре.` : `Готово: «${p.name}» — ${dealText(p, lang)}. Всё уже в игре.`;
  const iskry = got.iskry ? `${num(got.iskry)} ${plural(got.iskry, 'искра', 'искры', 'искр')}` : '';
  if (p?.once) return `Готово: стартовый набор — ${starterText(p)}. Тянку выбери в игре.`;
  // «Дары Тейвата» (04.12.2026): тянки верса, вещь наугад и украшения — какая вещь выпала, тянок выбрать, украшения надеть
  const it = got?.items?.[0];
  if (p?.deal && p.looks && p.pick && it) return `Готово: «${p.name}» — ${dealText(p)}. Выпала вещь: ${ITEMS.kinds[it.kind]?.name || it.kind} +${pctOf(it.q)}%. Тянок выбери в игре, украшения надень в окне «Профиль».`;
  if (p?.deal && p.looks && p.pick) return `Готово: «${p.name}» — ${dealText(p)}. Тянок выбери в игре, украшения надень в окне «Профиль».`;
  // набор с украшениями (26.11.2026): тянок в нём нет — надеть их в окне «Профиль»
  if (p?.deal && p.looks) return `Готово: «${p.name}» — ${dealText(p)}. Надень украшения в окне «Профиль».`;
  if (p?.deal && p.parts && !p.pick) return `Готово: «${p.name}» — ${dealText(p, lang)}. Всё уже в игре.`; // части с тянками не оставил
  if (p?.deal) return `Готово: «${p.name}» — ${dealText(p, lang)}. Тянок выбери в игре.`;
  return `Готово: ${iskry} зачислено. Открой игру — они уже там.`;
}
// подарок: покупателю — что и кому ушло (получателю — уведомление giftNotice)
const giftPaidText = (got) => `Готово: ${giftWhat(got.pack)} в подарок для ${got.to.nick}. Подарок уже в почте игры получателя.`;
// Сообщение бота после оплаты деньгами (game/money.js, 20.11.2026): как за звёзды, только «Блеск» — разовый, без продления
export function paidNote(packId, got, money = false, lang = 'ru') {
  if (got?.gift) return giftPaidText(got);
  const p = STARS_PACKS.find((x) => x.id === packId);
  if (money && p?.sub) return `Готово: «Блеск» до ${day(got.sub)} — каждый день ${num(SUB.dailyIskry)} искр и ${SUB.dailyStd} ${plural(SUB.dailyStd, 'крутка', 'крутки', 'круток')}. Оплачено разово: сам не продлится.`;
  return paidText(packId, got, false, lang);
}
// Уведомление получателю подарка (бот, вид sgift): не чаще раза в час, с выключателем «Напоминания от бота» (notify.js)
export function giftNotice(notify, got, now = Date.now()) {
  if (!notify || !got?.gift) return;
  notify.event(got.to.id, 'sgift', TEXTS.sgift(got.buyer || '', giftWhat(got.pack)), now);
}

const LABEL = { starter: 'Стартовый набор', sub: 'Подписка «Блеск»', pass: 'Премиум-пропуск' };
const serviceLabel = (service) => LABEL[service] || STARS_PACKS.find((x) => x.id === service)?.name || `${num(STARS_PACKS.find((x) => x.id === service)?.iskry ?? 0)} искр`;
// оплата деньгами (game/money.js): сумма в копейках или центах → «449 ₽» / «$5.49»; кто принял — ЮKassa или lava.top
export const PROVIDER_NAME = { yookassa: 'ЮKassa', lava: 'lava.top' };
export function moneyText(amount, currency) {
  const v = Math.abs(Number(amount) || 0) / 100;
  if (currency === 'USD') return `$${v.toFixed(2)}`;
  return `${v.toLocaleString('ru-RU', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} ₽`;
}
// чем заплачено: «N звёзд» или «449 ₽ (ЮKassa)»
const paidWith = (row) => (row.currency ? `${moneyText(row.amount, row.currency)}${row.provider ? ` (${PROVIDER_NAME[row.provider] || row.provider})` : ''}`
  : `${num(row.stars)} ${plural(row.stars, 'звезды', 'звёзд', 'звёзд')}`);
// название набора — по самому набору (сколько искр дала покупка с удвоением — в тексте возврата и в details журнала);
// подарок — с получателем: «Подарок: Стартовый набор → Ник»
const nickOf = (db, id) => (id ? loadUser(db, id)?.nick || `id ${id}` : '');
// акция-конструктор: какие части куплены — в скобках («Собери свою акцию (Mythic, искры)»)
const partsNote = (row) => { const p = STARS_PACKS.find((x) => x.id === row.pack); return p?.parts && row.parts ? ` (${partsLabel(partsPackSafe(p, row.parts))})` : ''; };
const packLabel = (row, db = null) => (row.gift_to ? `Подарок: ${serviceLabel(row.pack)}${partsNote(row)} → ${db ? nickOf(db, row.gift_to) : `id ${row.gift_to}`}` : `${serviceLabel(row.pack)}${partsNote(row)}`);

// Покупки игрока для админки: свежие сверху (подарки — с получателем; забрал ли он письмо). За деньги — сумма, валюта и
// кто принял (amount в копейках или центах): клиент пишет «449 ₽ · ЮKassa» вместо звёзд
export function purchasesOf(db, userId) {
  return db.prepare('SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').all(userId).map((r) => ({
    charge: r.charge_id, pack: r.pack, label: packLabel(r, db), stars: r.stars, at: r.created_at, refunded: r.refunded_at || null,
    ...(r.currency ? { amount: r.amount, currency: r.currency, provider: r.provider || null } : {}),
    ...(r.gift_to ? { giftTo: r.gift_to, giftClaimed: !!(r.gift_mail && letterClaimed(db, r.gift_mail, r.gift_to)) } : {}),
  }));
}
const letterClaimed = (db, mailId, toId) => !!db.prepare('SELECT claimed_at FROM mail_state WHERE mail_id = ? AND user_id = ?').get(mailId, toId)?.claimed_at;

// Возврат звёзд из админки: refundStarPayment (у подписки — ещё и отмена продления) и отмена того, что дала покупка,
// насколько это ещё можно: искры — сколько начислено (не ниже нуля), «Блеск» — кончается сейчас, премиум-пропуск
// снимается (забранные награды остаются), стартовый набор — снова в продаже, автобой с ним уходит, невыбранная тянка —
// тоже; удвоение первой покупки снова доступно. Доля пригласившего (purchaseShare) остаётся у него.
// Тестовые покупки (dev-…) возвращаются без Telegram.
// Оплата деньгами (20.11.2026, game/money.js; pay — makePay): ЮKassa — деньги возвращает её API (pay.refundMoney), lava.top —
// API возвратов у неё нет: игра снимает выданное, а деньги хозяин игры возвращает в кабинете lava.top (текст говорит об этом).
export async function refundPurchase(db, chargeId, bot, now = Date.now(), pay = null) {
  const row = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(chargeId) || fail('Покупка не найдена');
  if (row.refunded_at) fail(row.currency ? 'Деньги за неё уже вернули' : 'Звёзды за неё уже вернули');
  const p = STARS_PACKS.find((x) => x.id === row.pack);
  if (row.currency) {
    if (row.provider === 'yookassa') {
      if (!pay) fail('Оплата ЮKassa не подключена — верни деньги в её кабинете');
      try { await pay.refundMoney(row); } catch (e) { fail(`ЮKassa не вернула деньги: ${String(e.message).slice(0, 200)}`); }
    }
    return tx(db, () => {
      const cur = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(chargeId);
      if (cur.refunded_at) return { to: cur.user_id, toNick: loadUser(db, cur.user_id)?.nick || null, text: `деньги вернули: ${packLabel(cur, db)}` };
      const r = revokePurchase(db, cur, now, 'admin');
      if (cur.provider === 'lava') r.text += ' · деньги верни сам в кабинете lava.top: «Продажи» → эта покупка → «Вернуть»';
      return r;
    });
  }
  if (!chargeId.startsWith('dev-')) {
    try {
      // подарок «Блеска» — разовая оплата, не подписка: отменять нечего
      if (p?.sub && !row.gift_to) await bot('editUserStarSubscription', { user_id: row.user_id, telegram_payment_charge_id: chargeId, is_canceled: true }).catch(() => {});
      await bot('refundStarPayment', { user_id: row.user_id, telegram_payment_charge_id: chargeId });
    } catch (e) {
      fail(`Telegram не вернул звёзды: ${String(e.message).replace(/^Bot API \w+: /, '')}`);
    }
  }
  return tx(db, () => {
    // пока ждали Telegram, его refunded_payment мог прийти раньше и уже снять покупку
    const cur = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(chargeId);
    if (cur.refunded_at) return { to: cur.user_id, toNick: loadUser(db, cur.user_id)?.nick || null, text: `звёзды вернули: ${packLabel(cur, db)}` };
    return revokePurchase(db, cur, now, 'admin');
  });
}

// Снять то, что дала покупка (возврат из админки и мимо неё), отметить возврат и записать его в журнал транзакций.
// Вызывать внутри транзакции БД. Подарок (gift_to): письмо не забрано — отзывается, забрано — снимается у получателя.
// by — кто вернул: admin, telegram, yookassa / lava (деньги вернули в кабинете провайдера — пришёл его вебхук)
// набор покупки: у акции-конструктора — из тех частей, что были куплены (purchases.parts), иначе возврат снял бы и то, чего
// игрок не покупал
const packOfRow = (row) => { const p = STARS_PACKS.find((x) => x.id === row.pack); return p?.parts ? partsPackSafe(p, row.parts) : p; };
export function revokePurchase(db, row, now, by) {
  if (row.gift_to) return revokeGift(db, row, now, by);
  const p = packOfRow(row);
  const u = loadUser(db, row.user_id);
  const out = [`возврат ${paidWith(row)}: ${packLabel(row)}`];
  if (u) {
    const gave = row.iskry ?? p?.iskry ?? 0;
    if (gave) { const d = Math.min(u.iskry, gave); u.iskry -= d; out.push(`−${num(d)} искр`); }
    if (p && gave > p.iskry) u.purchases.first = u.purchases.first.filter((x) => x !== p.id);
    // возврат одной оплаты снимает её SUB.days дней: если «Блеск» оплачен дважды (grantPack складывает сроки),
    // дни второй оплаты остаются; оплата была одна — «Блеск» кончается сейчас, как и раньше
    if (p?.sub && u.sub?.until > now) {
      u.sub.until = Math.max(now, u.sub.until - SUB.days * 86400e3);
      out.push(u.sub.until > now ? `«Блеск» −${SUB.days} дней` : '«Блеск» отключён');
    }
    if (p?.pass && u.season?.premium) { u.season.premium = false; out.push('премиум снят'); }
    if (p?.once && u.purchases.starter) {
      u.purchases.starter = false;
      const before = u.claims.length;
      u.claims = u.claims.filter((c) => c.source !== `buy-${p.id}`);
      out.push(before > u.claims.length ? 'набор снят вместе с невыбранной тянкой' : 'набор снят');
    }
    if (p?.once) out.push(...revokeTickets(u, ticketsGiven(db, row)));
    if (p?.deal) out.push(...revokeDeal(u, p, `buy-${p.id}`, itemGiven(db, row)));
    if (p?.nyTickets) { const t = nyTakeTickets(u, p.nyTickets, now); if (t) out.push(`−${t} ${plural(t, 'вращение', 'вращения', 'вращений')} рулетки`); }
    if (p?.skin) out.push(...revokeSkin(u, p.skin));
    u.purchases.totalStars = Math.max(0, (u.purchases.totalStars || 0) - row.stars);
    saveUser(db, u);
  }
  db.prepare('UPDATE purchases SET refunded_at = ? WHERE charge_id = ?').run(now, row.charge_id);
  logTransaction(db, { userId: row.user_id, service: row.pack, date: now, kind: 'refund', stars: -row.stars, chargeId: row.charge_id,
    amount: row.currency ? -row.amount : null, currency: row.currency || null, details: { by, revoked: out.slice(1) } });
  return { to: row.user_id, toNick: u?.nick || null, text: out.join(', ') };
}

// Возврат по номеру платежа (game/money.js — деньги вернули в кабинете ЮKassa или lava.top, пришёл вебхук): снять выданное,
// если ещё не сняли. Вызывать внутри транзакции. null — такой покупки нет или уже возвращена.
export function revokeCharge(db, chargeId, now, by) {
  const r = db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(chargeId);
  if (!r || r.refunded_at) return null;
  return { row: r, ...revokePurchase(db, r, now, by) };
}

// Возврат звёзд за подарок (20.11.2026): звёзды — покупателю; письмо ещё не забрано — отзывается (у получателя ничего не
// было), забрано — с получателя снимается то же, что сняли бы с покупателя за свою покупку (без ×2 — его у подарка нет)
function revokeGift(db, row, now, by) {
  const p = packOfRow(row);
  const u = loadUser(db, row.user_id);
  const to = loadUser(db, row.gift_to);
  const out = [`возврат ${paidWith(row)}: ${packLabel(row, db)}`];
  const letter = row.gift_mail ? db.prepare('SELECT revoked_at, reward FROM mail WHERE id = ?').get(row.gift_mail) : null;
  if (letter && !letterClaimed(db, row.gift_mail, row.gift_to)) {
    if (!letter.revoked_at) db.prepare('UPDATE mail SET revoked_at = ? WHERE id = ?').run(now, row.gift_mail);
    out.push('письмо-подарок отозвано, не забранным');
  } else if (to) {
    const gave = row.iskry || 0;
    if (gave) { const d = Math.min(to.iskry, gave); to.iskry -= d; out.push(`у получателя −${num(d)} искр`); }
    if (p?.sub && to.sub?.until > now) {
      to.sub.until = Math.max(now, to.sub.until - SUB.days * 86400e3);
      out.push(to.sub.until > now ? `у получателя «Блеск» −${SUB.days} дней` : 'у получателя «Блеск» отключён');
    }
    if (p?.pass && to.season?.premium) { to.season.premium = false; out.push('у получателя премиум снят'); }
    if (p?.once && to.purchases.starter) {
      to.purchases.starter = false;
      const before = to.claims.length;
      to.claims = to.claims.filter((c) => c.source !== `mail-${row.gift_mail}`);
      out.push(before > to.claims.length ? 'у получателя набор снят вместе с невыбранной тянкой' : 'у получателя набор снят');
    }
    // крутки стартового набора — сколько их было в забранном письме (подарок до 25.11.2026 их не давал)
    if (p?.once) out.push(...revokeTickets(to, jsonOf(letter?.reward)?.ticketsVerse).map((x) => `у получателя ${x}`));
    if (p?.deal) out.push(...revokeDeal(to, p, `mail-${row.gift_mail}`, jsonOf(letter?.reward)?.item).map((x) => `у получателя ${x}`));
    // вращения рулетки и наряд в подарок (14.12.2026)
    if (p?.nyTickets) { const t = nyTakeTickets(to, p.nyTickets, now); if (t) out.push(`у получателя −${t} ${plural(t, 'вращение', 'вращения', 'вращений')} рулетки`); }
    if (p?.skin) out.push(...revokeSkin(to, p.skin).map((x) => `у получателя ${x}`));
    saveUser(db, to);
  }
  if (u) {
    u.purchases.totalStars = Math.max(0, (u.purchases.totalStars || 0) - row.stars);
    saveUser(db, u);
  }
  db.prepare('UPDATE purchases SET refunded_at = ? WHERE charge_id = ?').run(now, row.charge_id);
  logTransaction(db, { userId: row.user_id, service: row.pack, date: now, kind: 'refund', stars: -row.stars, chargeId: row.charge_id,
    amount: row.currency ? -row.amount : null, currency: row.currency || null,
    giftTo: row.gift_to, details: { by, gift: { to: row.gift_to, nick: to?.nick || null }, revoked: out.slice(1) } });
  return { to: row.user_id, toNick: u?.nick || null, text: out.join(', ') };
}

// Возврат за набор акции (20.11.2026): отметка «куплено» снимается (набор снова можно купить, пока акция идёт), крутки и
// эссенция набора — сколько их ещё есть, невыбранные тянки — те, что из этого набора (src — их источник); выбранные
// остаются, как у стартового набора. u меняется, сохраняет вызывающий. Возвращает строки для текста возврата.
// item — вещь наугад, которую выдала эта покупка («Дары Тейвата», 04.12.2026): { kind, q } из журнала или письма; надетую
// снимает с карты (revokeItem в items.js), проданной за жетоны гильдии уже нет — строка об этом
function revokeDeal(u, p, src, item = null) {
  const out = [];
  if (u.purchases.deals?.[p.id]) { delete u.purchases.deals[p.id]; out.push('набор акции снят'); }
  const t = Math.min(u.tickets?.verse || 0, p.ticketsVerse || 0);
  if (t) { u.tickets.verse -= t; out.push(`−${t} ${plural(t, 'крутка', 'крутки', 'круток')} баннера`); }
  const e = Math.min(u.essence || 0, p.essence || 0);
  if (e) { u.essence -= e; out.push(`−${e} эссенции`); }
  const before = u.claims.length;
  u.claims = u.claims.filter((c) => c.source !== src);
  if (before > u.claims.length) out.push(`невыбранных тянок снято: ${before - u.claims.length}`);
  if (p.looks) out.push(...revokeLooks(u, p.looks)); // украшения акции (26.11.2026): надетое снимается
  if (p.item && item) out.push(revokeItem(u, item.kind, item.q) ? `−${itemName(item.kind, item.q)}` : `вещи «${itemName(item.kind, item.q)}» уже нет`);
  if (p.nySpins) { const t = nyTakeTickets(u, p.nySpins); if (t) out.push(`−${t} ${plural(t, 'вращение', 'вращения', 'вращений')} рулетки`); } // новогодняя акция
  return out;
}
// Крутки стартового набора при возврате (25.11.2026: набор стал давать 30 круток баннера, раньше — ни одной): снимается
// столько, сколько выдала эта покупка (ticketsGiven) и сколько их ещё есть. u меняется, сохраняет вызывающий
function revokeTickets(u, n) {
  const t = Math.min(u.tickets?.verse || 0, Math.max(0, Number(n) || 0));
  if (!t) return [];
  u.tickets.verse -= t;
  return [`−${t} ${plural(t, 'крутка', 'крутки', 'круток')} баннера`];
}
const jsonOf = (s) => { try { return JSON.parse(s || 'null'); } catch { return null; } };
// что выдала своя покупка: details журнала транзакций этого платежа (то, что вернул grantPack)
const givenOf = (db, row) => jsonOf(db.prepare(`SELECT details FROM transactions WHERE charge_id = ? AND kind IN ('payment', 'test') LIMIT 1`).get(row.charge_id)?.details);
// сколько круток баннера выдала своя покупка. Набор, купленный до 25.11.2026, круток не давал — его возврат их и не снимет
// (крутки берутся из журнала, не из нынешнего config.js)
const ticketsGiven = (db, row) => givenOf(db, row)?.ticketsVerse || 0;
// какая вещь выпала своей покупке («Дары Тейвата», 04.12.2026) — { kind, q } или null
const itemGiven = (db, row) => givenOf(db, row)?.items?.[0] || null;
// что внутри набора акции — для сообщений бота и счёта Telegram: «5 Mythic на выбор, 75 000 искр, 100 круток баннера и
// 300 эссенции». Одной фразой: английский словарь (server/i18n-en.js) переводит её целиком — у набора акции все четыре части
// тянки только одного верса (pick.verse, акция «Дары Тейвата», 03.12.2026) — «3 Mythic из «Геншин Импакт» на выбор, …»:
// своя фраза и свой шаблон словаря (название верса переводится вставкой)
// акция-конструктор (p.parts, 10.12.2026) — списком оставленных частей на языке lang (deal-parts.js partsText): частей
// может быть любое число, один шаблон словаря их не покроет
// новогодние акции (14.12.2026, p.nySpins) — списком на языке lang, как у конструктора: состав у них разный
export const dealText = (p, lang = 'ru') => (p.nySpins ? nyDealText(p, lang) : p.parts ? partsText(p, lang) : p.looks && p.pick?.verse && p.item ? giftsText(p) : p.looks ? looksText(p) : p.pick?.verse
  ? `${p.picks || 1} ${RARITY[p.pick.rarity].label} из «${VERSE[p.pick.verse]?.name || p.pick.verse}» на выбор, ${num(p.iskry || 0)} искр, ${num(p.ticketsVerse || 0)} круток баннера и ${num(p.essence || 0)} эссенции`
  : `${p.picks || 1} ${RARITY[p.pick?.rarity || 'mythic'].label} на выбор, ${num(p.iskry || 0)} искр, ${num(p.ticketsVerse || 0)} круток баннера и ${num(p.essence || 0)} эссенции`);
// набор с украшениями (акция «Сладкая тьма», 26.11.2026): «10 000 искр, 100 эссенции, рамка профиля, титул «Милая тьма», фон
// профиля, витрина и 6 живых эмодзи» — тоже одной фразой под один шаблон словаря (название титула переводится вставкой);
// без эссенции — своя фраза и свой шаблон
const looksText = (p) => {
  const t = TITLES[p.looks.title] || '', n = EMOTE_PACKS[p.looks.emotes]?.ids.length || 0;
  return p.essence ? `${num(p.iskry || 0)} искр, ${num(p.essence)} эссенции, рамка профиля, титул «${t}», фон профиля, витрина и ${n} живых эмодзи`
    : `${num(p.iskry || 0)} искр, рамка профиля, титул «${t}», фон профиля, витрина и ${n} живых эмодзи`;
};
// «Дары Тейвата» (04.12.2026): тянки верса, искры, крутки, эссенция, вещь наугад и набор украшений — «3 Mythic из «Геншин
// Импакт» на выбор, 100 000 искр, 350 круток баннера, 500 эссенции, случайная золотая вещь +10%, рамка профиля, титул
// «Путешественница», фон профиля, витрина и 6 живых эмодзи». Одной фразой под один шаблон словаря; в счёте Telegram с
// «— акция недели, один на игрока» — не длиннее 255 знаков и по-английски (test/promo-teyvat.test.js). Вещь — вставкой из
// ITEM_RU (слово переводит словарь целиком): шаблон словаря без русских слов вне вставок («{0} +{1}%») сервер не берёт
const ITEM_RU = ['случайная бронзовая вещь', 'случайная серебряная вещь', 'случайная золотая вещь']; // качество 1–3: +4 / +7 / +10%
const pctOf = (q) => Math.round(ITEMS.pct[q - 1] * 100);
const giftsText = (p) => {
  const t = TITLES[p.looks.title] || '', n = EMOTE_PACKS[p.looks.emotes]?.ids.length || 0;
  return `${p.picks || 1} ${RARITY[p.pick.rarity].label} из «${VERSE[p.pick.verse]?.name || p.pick.verse}» на выбор, ${num(p.iskry || 0)} искр, ${num(p.ticketsVerse || 0)} круток баннера, ${num(p.essence || 0)} эссенции, ${ITEM_RU[p.item.q - 1]} +${pctOf(p.item.q)}%, рамка профиля, титул «${t}», фон профиля, витрина и ${n} живых эмодзи`;
};
// что внутри стартового набора (25.11.2026) — для счёта Telegram и сообщения бота: «Legendary на выбор, 5 000 искр, 30 круток
// баннера и автобой навсегда». Тоже одной фразой, как dealText: её переводит один шаблон словаря
export const starterText = (p) => `${RARITY[p.pick?.rarity || 'legendary'].label} на выбор, ${num(p.iskry || 0)} искр, ${num(p.ticketsVerse || 0)} круток баннера и автобой навсегда`;

// ---------- журнал транзакций (таблица transactions, db.js) ----------
// Запись — одна на платёж и вид: повтор того же платежа (вебхук прислал дважды) не задвоит журнал. giftTo — подарок:
// кому (20.11.2026; платил user_id). amount / currency — оплата деньгами (game/money.js): копейки или центы, возврат —
// с минусом; у звёзд пусто
export function logTransaction(db, { userId, service, date, kind, stars, chargeId = null, details = null, giftTo = null, amount = null, currency = null }) {
  db.prepare(`INSERT OR IGNORE INTO transactions (user_id, service, date, kind, stars, charge_id, details, gift_to, amount, currency)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(userId, service, date, kind, stars, chargeId, details ? JSON.stringify(details) : null, giftTo, amount, currency);
}

const KIND_NAME = { payment: 'оплата', renewal: 'продление', refund: 'возврат', test: 'тест' };

// Отчёт «Оплаты» для админки: за сегодня (по Москве), 7 и 30 дней и всё время — сколько звёзд пришло (оплаты и продления),
// сколько вернули, итог, покупок и покупателей; услуги за 30 дней; последние транзакции. Тестовые покупки — отдельно.
export function paymentsReport(db, now = Date.now()) {
  const MSK = 3 * 3600e3;
  const today = Math.floor((now + MSK) / 86400e3) * 86400e3 - MSK;
  const period = (from) => {
    const r = db.prepare(`SELECT
        coalesce(sum(CASE WHEN kind IN ('payment', 'renewal') THEN stars END), 0) AS income,
        coalesce(-sum(CASE WHEN kind = 'refund' AND charge_id NOT LIKE 'dev-%' THEN stars END), 0) AS refunds,
        count(CASE WHEN kind IN ('payment', 'renewal') THEN 1 END) AS count,
        count(DISTINCT CASE WHEN kind IN ('payment', 'renewal') THEN user_id END) AS buyers,
        count(CASE WHEN kind = 'test' OR (kind = 'refund' AND charge_id LIKE 'dev-%') THEN 1 END) AS tests
      FROM transactions WHERE date >= ?`).get(from);
    // деньги (game/money.js, 20.11.2026): рубли и доллары отдельно, в копейках и центах, за вычетом возвратов
    const m = (cur) => db.prepare(`SELECT coalesce(sum(CASE WHEN kind = 'payment' THEN amount END), 0)
        + coalesce(sum(CASE WHEN kind = 'refund' THEN amount END), 0) AS net
      FROM transactions WHERE date >= ? AND currency = ?`).get(from, cur).net;
    return { ...r, net: r.income - r.refunds, rub: m('RUB'), usd: m('USD') };
  };
  const month = now - 30 * 86400e3;
  return {
    periods: [['Сегодня', today], ['7 дней', now - 7 * 86400e3], ['30 дней', month], ['Всё время', 0]].map(([label, from]) => ({ label, ...period(from) })),
    services: db.prepare(`SELECT service, count(*) AS count, sum(stars) AS stars,
        coalesce(sum(CASE WHEN currency = 'RUB' THEN amount END), 0) AS rub, coalesce(sum(CASE WHEN currency = 'USD' THEN amount END), 0) AS usd
      FROM transactions WHERE kind IN ('payment', 'renewal') AND date >= ? GROUP BY service ORDER BY stars DESC, rub DESC`).all(month)
      .map((r) => ({ ...r, label: serviceLabel(r.service) })),
    // возврат тестовой покупки (dev-…) — тоже тест: в «возвраты» и итог не идёт, в списке бледный
    // подарок (gift_to) — «Подарок: набор → ник получателя»
    recent: db.prepare(`SELECT t.id, t.user_id, t.service, t.date, t.kind, t.stars, t.charge_id, t.gift_to, t.amount, t.currency, u.nick, g.nick AS gift_nick FROM transactions t
      LEFT JOIN users u ON u.id = t.user_id LEFT JOIN users g ON g.id = t.gift_to ORDER BY t.date DESC, t.id DESC LIMIT 40`).all()
      .map((r) => {
        const devRefund = r.kind === 'refund' && String(r.charge_id || '').startsWith('dev-');
        return { id: r.id, user: r.user_id, nick: r.nick || null, date: r.date,
          label: r.gift_to ? `Подарок: ${serviceLabel(r.service)} → ${r.gift_nick || `id ${r.gift_to}`}` : serviceLabel(r.service),
          ...(r.gift_to ? { giftTo: r.gift_to, giftNick: r.gift_nick || null } : {}),
          // оплата деньгами: сумма со знаком и валюта, чем принято — по номеру платежа (yk: / lava:)
          ...(r.currency ? { amount: r.amount, currency: r.currency, money: `${r.amount < 0 ? '−' : '+'}${moneyText(r.amount, r.currency)}`,
            provider: String(r.charge_id || '').startsWith('lava:') ? 'lava' : 'yookassa' } : {}),
          kind: devRefund ? 'test' : r.kind, kindName: devRefund ? 'возврат теста' : KIND_NAME[r.kind], stars: r.stars };
      }),
  };
}

// ---------- команды бота для оплаты: /paysupport, /support, /terms ----------
// Telegram требует от бота с оплатой условия (/terms) и понятный способ связаться с поддержкой.
export const BOT_COMMANDS = [
  { command: 'start', description: 'Открыть игру' },
  { command: 'paysupport', description: 'Помощь с оплатой' },
  { command: 'support', description: 'Поддержка' },
  { command: 'terms', description: 'Условия покупок' },
];
// Условия покупок — черновик (09.11.2026), правит хозяин игры
export const TERMS_TEXT = [
  'Условия покупок в UWU',
  '',
  // 20.11.2026 — и оплата деньгами (game/money.js): рубли через ЮKassa, доллары через lava.top; «Блеск» за деньги — разово;
  // 23.11.2026 — рубли и через lava.top (СБП, карты РФ), в долларах ещё Apple Pay
  '1. В игре продаются цифровые товары: искры, стартовый набор, «Блеск» и премиум-пропуск — за звёзды Telegram, рублями (СБП и карты РФ — через ЮKassa или lava.top) и долларами (lava.top: карты, Apple Pay и PayPal). Они действуют только в игре, их нельзя вывести или обменять на деньги.',
  '2. Покупка зачисляется сразу после оплаты, бот присылает подтверждение. Не пришла — напиши в /paysupport: зачислим или вернём оплату. Подарок приходит получателю в почту игры.',
  '3. «Блеск» за звёзды продлевается сам раз в 30 дней, отменить — в Telegram, в разделе звёзд: оплаченные дни останутся. За рубли и доллары — 30 дней разово.',
  '4. Оплату возвращаем, если покупка не зачислилась или не работает из-за ошибки игры. Потраченное в игре не возвращается.',
  '5. Оплату проводят Telegram, ЮKassa и lava.top — данных карт мы не видим. Почту берём только для чеков.',
  '6. Условия могут меняться — новые действуют для покупок после изменения.',
].join('\n');

// Картинки к командам (собирает promo/telegram/make.py: проводница с письмом, сундуком, картами + заголовок).
// Заменил картинку — подними v: Telegram и Cloudflare держат её по адресу.
export const CMD_IMAGES = {
  support: '/visuals/bot/cmd-support.jpg?v=1',
  paysupport: '/visuals/bot/cmd-paysupport.jpg?v=1',
  terms: '/visuals/bot/cmd-terms.jpg?v=2', // 20.11.2026 — новые обложки карт
};
// английская версия — те же картинки с английскими надписями (promo/telegram/make.py en)
export const CMD_IMAGES_EN = Object.fromEntries(Object.entries(CMD_IMAGES).map(([k, v]) => [k, v.replace('.jpg?', '-en.jpg?')]));
const escHtml = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

// Текст ответа на команду (HTML): жирный заголовок, id игрока — моноширинным (копируется нажатием)
// lang — язык игрока (i18n.js botLang): части текста переводятся по отдельности, ключи — в server/i18n-en.js
export function commandText(db, env, cmd, userId, lang = 'ru') {
  const t = (s) => tr(s, lang);
  if (cmd === 'terms') {
    const [title, ...rest] = TERMS_TEXT.split('\n').map(t);
    return `<b>${escHtml(title)}</b>\n${escHtml(rest.join('\n'))}`;
  }
  const link = supportLink(db, env);
  const id = userId ? t(`\nТвой id в игре: <code>${userId}</code>`) : '';
  const title = t(cmd === 'paysupport' ? 'Помощь с оплатой' : 'Поддержка UWU');
  if (!link) return `<b>${title}</b>\n${t('Поддержка пока не подключена.')}${id}`;
  return `<b>${title}</b>\n${t(`Напиши ${link.replace('https://t.me/', '@')} — ответим.`)}${cmd === 'paysupport' ? t(' Укажи, когда и что покупал.') : ''}${id}`;
}

// baseUrl — адрес игры (index.js appUrl): с него Telegram берёт картинку. Нет адреса или фото не ушло — тот же текст без него.
export async function botCommand(db, env, msg, bot, baseUrl = null) {
  const cmd = /^\/(paysupport|support|terms)(?:@\w+)?(?:\s|$)/.exec(String(msg.text || ''))?.[1];
  if (!cmd) return false;
  const lang = botLang(msg.from && loadUser(db, msg.from.id), msg.from?.language_code);
  const text = commandText(db, env, cmd, msg.from?.id, lang);
  if (baseUrl) {
    try {
      await bot('sendPhoto', { chat_id: msg.chat.id, photo: new URL((lang === 'en' ? CMD_IMAGES_EN : CMD_IMAGES)[cmd], baseUrl).href, caption: text, parse_mode: 'HTML' });
      return true;
    } catch {} // картинка не дошла — ниже тем же текстом
  }
  await bot('sendMessage', { chat_id: msg.chat.id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } });
  return true;
}
