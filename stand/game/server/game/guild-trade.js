// Доска обмена гильдии (часть «б», 15.11.2026, docs/gildii.md §8). Объявление — «хочу осколок want, отдам за него один из
// opts» одной редкости; его видит вся гильдия. С 28.11.2026 предложить можно до GUILD.trade.optsMax своих тянок на выбор
// (хозяин игры: «а за нее могу предложить вот эти на выбор… чтобы чел сам выбрал какая ему нужна»; до этого — ровно одну,
// она и сейчас лежит в give — первая из opts). Откликнуться может любой участник, у кого есть свободный осколок want: он сам
// выбирает, какую из предложенных получит, и обмен проходит сразу — автор согласился, когда вешал объявление. Предложенные
// осколки не держатся (хозяин игры, 28.11.2026: «Не держать»): автор может их продать или отдать в другом обмене — такие
// гаснут в объявлении (out), при отклике всё проверяется заново. Правила те же, что у обычного обмена (trade.js): оба
// GUILD.trade.days дней в этой гильдии, 10-й уровень, 2-й остров, общие лимиты, комиссия с обоих. С человека — не больше
// GUILD.trade.adsMax объявлений, на одну тянку — одно; живут GUILD.trade.adDays дней. Вышел из гильдии — объявления
// снимаются (dropTrades, зовёт guild.js).

import { GUILD, RARITY } from '../config.js';
import { CARD } from '../cards.js';
import { loadUser, saveUser } from '../db.js';
import { shownPhoto } from '../avatars.js';
import { GameError, fail, freeShards, altArt } from './user.js';
import { checkPair, checkLimits, checkSelf, limitsView, tradeFee, feeFail, hoursLeft, swapShards, tradableList, tradesView, dropGuildOffers } from './trade.js';

const T = GUILD.trade;
const AD_MS = T.adDays * 86400e3;
const memberOf = (db, uid) => db.prepare('SELECT * FROM guild_members WHERE user_id = ?').get(uid) || null;
const need = (db, u) => memberOf(db, u.id) || fail('Ты не в гильдии');
const toId = (x) => { const n = typeof x === 'number' || typeof x === 'string' ? Number(x) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : fail('Объявления уже нет'); };
const expire = (db, now) => db.prepare('DELETE FROM guild_ads WHERE created_at <= ?').run(now - AD_MS);
const who = (p) => ({ id: p.id, nick: p.nick, avatar: p.profile.avatar, photo: shownPhoto(p), avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0 });
const isCard = (id) => typeof id === 'string' && Object.hasOwn(CARD, id);

// Что предложено в объявлении: opts (JSON, с 28.11.2026) или одна give — у объявлений, повешенных раньше. Только карты,
// которые есть в игре и всё ещё этой редкости (карту могли убрать или сменить ей редкость в админке)
function optsOf(ad) {
  let list = null;
  try { list = JSON.parse(ad.opts || 'null'); } catch {}
  if (!Array.isArray(list) || !list.length) list = [ad.give];
  return list.filter((id) => isCard(id) && CARD[id].rarity === ad.rarity);
}
// Что автор отдаёт на выбор — из тела запроса: список opts (клиент с 28.11.2026) или одна give (прежний клиент). Тело
// чужое: только строки-карты из игры, без повторов, не больше optsMax
function optsFrom(body) {
  const raw = Array.isArray(body?.opts) ? body.opts : typeof body?.give === 'string' ? [body.give] : null;
  if (!raw?.length) fail('Нет такой карты');
  if (raw.length > T.optsMax) fail(`На выбор можно предложить не больше ${T.optsMax} тянок`);
  if (!raw.every((id) => isCard(id) && !CARD[id].special)) fail('Нет такой карты');
  if (new Set(raw).size !== raw.length) fail('Тянка предложена дважды');
  return raw;
}

// Проверки отклика: всё, что нужно для обмена u (откликается: отдаёт want, получает got — одну из предложенных) с автором
// объявления. got не задан (вид доски) — есть ли у автора ещё хоть одна из предложенных. Возвращает комиссию; нельзя —
// отказ с причиной.
function checkTake(db, u, ad, owner, now, got = null) {
  const via = checkPair(db, u, owner, now);
  checkLimits(u, ad.rarity, now, 'У тебя');
  checkLimits(owner, ad.rarity, now, 'У участника');
  const opts = optsOf(ad);
  if (got ? freeShards(owner.cards[got]) < 1 : !opts.some((id) => freeShards(owner.cards[id]) > 0)) {
    fail(!got && opts.length > 1 ? 'У участника этих осколков уже нет' : 'У участника этого осколка уже нет');
  }
  if (freeShards(u.cards[ad.want]) < 1) fail('У тебя нет свободного осколка этой тянки');
  const fee = tradeFee(ad.rarity, via);
  if (u.iskry < fee) feeFail(fee, u.iskry);
  if (owner.iskry < fee) fail('Участнику не хватает искр на комиссию');
  return fee;
}
const reason = (fn) => { try { fn(); return null; } catch (e) { if (e instanceof GameError) return e.message; throw e; } };
// Своё объявление: не возьмут ли его из-за самого автора — его лимиты обменов этой редкости и искры на комиссию
// (25.11.2026: автор не видел, что его объявление сейчас никто не сможет взять; что осколка больше нет — это gone)
function ownStuck(u, ad, fee, now) {
  return reason(() => {
    checkLimits(u, ad.rarity, now, 'У тебя');
    if (u.iskry < fee) feeFail(fee, u.iskry);
  });
}
// Сам игрок пока не может меняться: стаж в гильдии, уровень, остров (19.11.2026, разбор «Обмена», п. 2 и 3) — одна причина на
// всю доску, а не под каждым объявлением; с ней же нельзя и повесить объявление
const readyOf = (m) => m.joined_at + T.days * 86400e3;
function selfReason(u, m, now) {
  return reason(() => {
    // меньше суток — часами (25.11.2026: у игроков, пробывших в гильдии 2,9 суток, писало «через 1 дн.»)
    const left = readyOf(m) - now;
    if (left > 0) fail(left < 86400e3 ? `Доска обмена откроется через ${hoursLeft(left)} ч. в гильдии` : `Доска обмена откроется через ${Math.ceil(left / 86400e3)} дн. в гильдии`);
    checkSelf(u, 'Тебе');
  });
}

// Доска: объявления гильдии (свои — первыми) и по каждому чужому — можно ли откликнуться (block — почему нет).
// Тут же обычные предложения обмена игрока (trades: входящие, исходящие, недавние) — в гильдии меняются и напрямую.
export function adsView(db, u, now = Date.now()) {
  const m = need(db, u);
  expire(db, now);
  const level = db.prepare('SELECT level FROM guilds WHERE id = ?').get(m.guild_id)?.level || 1;
  const rows = db.prepare('SELECT * FROM guild_ads WHERE guild_id = ? ORDER BY id DESC').all(m.guild_id);
  const fees = Object.fromEntries(Object.keys(RARITY).map((r) => [r, tradeFee(r, { via: 'guild', level })]));
  const ads = rows.map((ad) => {
    const mine = ad.user_id === u.id;
    const p = mine ? u : loadUser(db, ad.user_id);
    if (!p) return null;
    const block = mine ? null : reason(() => checkTake(db, u, ad, p, now));
    // opts — что предложено на выбор (у прежних объявлений — одна give), out — каких из них у автора уже нет: их не
    // выбрать; gone — нет ни одной.
    // своё — stuck: не возьмут ли из-за меня самого (лимиты, искры); чужое — have: сколько у меня свободных осколков
    // нужной автору тянки. Осколок есть, а мешает другое (комиссия, лимиты) — клиент не прячет такое объявление в
    // «Сейчас нельзя» и пишет под ним, чего не хватает (25.11.2026, жалоба на Mythic)
    const opts = optsOf(ad), out = opts.filter((id) => freeShards(p.cards[id]) < 1);
    return { id: ad.id, give: ad.give, opts, out, want: ad.want, rarity: ad.rarity, at: ad.created_at, mine, by: who(p), block,
      gone: out.length === opts.length,
      ...(mine ? { stuck: ownStuck(u, ad, fees[ad.rarity], now) } : { have: freeShards(u.cards[ad.want]) }) };
  }).filter(Boolean).sort((a, b) => Number(b.mine) - Number(a.mine));
  const cut = level >= T.perkLevel;
  return { ads, max: T.adsMax, left: Math.max(0, T.adsMax - ads.filter((a) => a.mine).length), days: T.days, adDays: T.adDays,
    optsMax: T.optsMax, // сколько своих тянок можно предложить на выбор в одном объявлении
    readyAt: readyOf(m), // с какого времени игрок сам может меняться в гильдии
    self: selfReason(u, m, now), limits: limitsView(u, now), // почему сам пока не может (одна на доску) и лимиты обменов
    fees, cut: cut ? T.perkCut : 0,
    trades: tradesView(db, u, now) };
}

// Что игрок может выставить: свои свободные осколки этой редкости (хочет он любую другую тянку той же редкости —
// список клиент берёт из состава карт)
export function adOptions(db, u, rarity) {
  need(db, u);
  if (typeof rarity !== 'string' || !Object.hasOwn(RARITY, rarity)) fail('Нет такой редкости');
  return { rarity, mine: tradableList(u, rarity) };
}

// Повесить объявление: { want, opts: [id, …] } — хочу want, отдам одну из opts на выбор; прежний клиент шлёт { give, want }
export function postAd(db, u, body, now = Date.now()) {
  const m = need(db, u);
  expire(db, now);
  const want = body?.want;
  const opts = optsFrom(body), cw = isCard(want) ? CARD[want] : null;
  if (!cw || cw.special) fail('Нет такой карты');
  if (opts.some((id) => CARD[id].rarity !== cw.rarity)) fail('Меняться можно только осколками одной редкости');
  if (opts.includes(want)) fail('Это одна и та же тянка');
  const self = selfReason(u, m, now); // стаж в гильдии, уровень, остров: объявление, которое никто не сможет взять, не вешается
  if (self) fail(self);
  if (opts.some((id) => freeShards(u.cards[id]) < 1)) fail('Этого осколка нет (или он из награды — такие не обмениваются)');
  // на одну тянку — одно объявление: всё, что готов за неё отдать, — в нём (до 28.11.2026 второе отличалось одной give)
  const own = db.prepare('SELECT want FROM guild_ads WHERE user_id = ?').all(u.id);
  if (own.some((a) => a.want === want)) fail('На эту тянку объявление у тебя уже висит');
  if (own.length >= T.adsMax) fail(`Объявлений на доске — не больше ${T.adsMax} с игрока`);
  db.prepare('INSERT INTO guild_ads (guild_id, user_id, give, want, rarity, opts, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(m.guild_id, u.id, opts[0], want, cw.rarity, JSON.stringify(opts), now);
  return adsView(db, u, now);
}

export function dropAd(db, u, id, now = Date.now()) {
  need(db, u);
  db.prepare('DELETE FROM guild_ads WHERE id = ? AND user_id = ?').run(toId(id), u.id);
  return adsView(db, u, now);
}

// Отклик на объявление: обмен сразу. u отдаёт осколок want и получает pick — ту из предложенных, что выбрал сам; автор —
// наоборот. Всё в одной транзакции запроса (api.js): проверки (у обоих осколки ещё есть и свободны, лимиты, комиссия),
// обмен, снятие объявления и запись в историю обменов.
export function takeAd(db, u, id, now = Date.now(), pick = null) {
  const m = need(db, u);
  expire(db, now);
  const ad = db.prepare('SELECT * FROM guild_ads WHERE id = ? AND guild_id = ?').get(toId(id), m.guild_id);
  if (!ad) fail('Объявления уже нет');
  if (ad.user_id === u.id) fail('Это твоё объявление');
  const owner = loadUser(db, ad.user_id);
  if (!owner) fail('Игрок не найден');
  // прежний клиент выбора не шлёт — берёт первую предложенную (её он и показывал)
  const got = pick === undefined || pick === null ? ad.give : pick;
  if (typeof got !== 'string' || !optsOf(ad).includes(got)) fail('Этой тянки в объявлении нет');
  const fee = checkTake(db, u, ad, owner, now, got);
  const r = swapShards(owner, u, got, ad.want, ad.rarity, fee, now);
  saveUser(db, owner);
  db.prepare('DELETE FROM guild_ads WHERE id = ?').run(ad.id);
  // в общую историю обменов — как состоявшийся (автор объявления — предложивший)
  db.prepare("INSERT INTO trades (from_id, to_id, give, want, rarity, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'done', ?, ?)")
    .run(owner.id, u.id, got, ad.want, ad.rarity, now, now);
  return { got, gave: ad.want, unlocked: r.unlockedB, fee, by: owner.nick, ...adsView(db, u, now) };
}

// Игрок больше не в гильдии: его объявления и предложения, державшиеся на общей гильдии, снимаются
export function dropTrades(db, uid, now = Date.now()) {
  db.prepare('DELETE FROM guild_ads WHERE user_id = ?').run(uid);
  dropGuildOffers(db, uid, now);
}
