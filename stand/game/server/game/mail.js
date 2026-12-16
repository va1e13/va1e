// Почта (17.11.2026, хозяин игры: «давай создадим почту куда игрокам будут приходить награды с сообщениями от разрабов через
// админку»). Письмо — заголовок, текст и, если нужно, награда; одному игроку или всем. Пишут админы (окно «Админка», вкладка
// «Почта»: admin/mail, admin/mail/send, admin/mail/revoke), игрок читает письма в почте — конверт в верхней полосе (mail,
// mail/read, mail/claim, mail/claim-all) и забирает награду сам. Письмо «всем» видят те, кто был в игре, когда его отправили;
// с галочкой «и новым» — ещё и те, кто придёт, пока оно действует. Письмо живёт MAIL.days дней (админ выбирает до maxDays),
// отозванное пропадает у всех, незабранная награда в нём сгорает. Текст письма — как его написал админ: в ответе он лежит
// в поле raw (перевод ответа английскому игроку его не трогает, server/i18n.js), английский вариант — если админ его вписал.
import { RARITY, ITEMS, SUB, TITLES, plural } from '../config.js';
import { fail, grant, subDaily } from './user.js';
import { addItem, itemName } from './items.js';
import { isItemKind, isItemQ, VERSE } from '../cards.js';
import { ensureSeason } from './season.js';
import { tr } from '../i18n.js';
import { grantLooks } from './looks.js';
import { nyAddTickets } from './newyear.js';
import { grantSkin } from './skins.js';
import { SKINS } from '../../public/cosmetics.js'; // новогодняя акция в подарок (14.12.2026): вращения рулетки
import { partsText, nyDealText } from './deal-parts.js'; // акция-конструктор (10.12.2026): в подарке — только оставленные части

// paidDays — подарок за звёзды (sendPackGift): за него заплатили, поэтому в почте он не сгорает (срок — на годы вперёд)
export const MAIL = { days: 30, maxDays: 90, title: 80, body: 2000, list: 50, admin: 30, from: 'Команда UWU', fromEn: 'UWU team', paidDays: 3650 };
// что можно вложить в письмо и предел за раз (опечатка лишним нулём не должна уйти всем игрокам)
export const MAIL_REWARDS = [
  { id: 'iskry', label: 'Искры', max: 100000 },
  { id: 'ticketsVerse', label: 'Крутки баннера', max: 100 },
  { id: 'ticketsStd', label: 'Крутки стандартного', max: 100 },
  { id: 'essence', label: 'Эссенция', max: 10000 },
  { id: 'pick', label: 'Тянка на выбор', max: 5, rarity: true },
];
const KIND = Object.fromEntries(MAIL_REWARDS.map((k) => [k.id, k]));

const clean = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const readJson = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

// Награда из формы админки: { iskry, ticketsVerse, ticketsStd, essence, pick: { rarity, n } } — пустые поля пропускаются,
// числа — целые от 1 до предела. Ничего не вложено — null (письмо без награды).
export function mailReward(r) {
  if (!r || typeof r !== 'object') return null;
  const out = {};
  for (const k of MAIL_REWARDS) {
    if (k.rarity) continue;
    const v = r[k.id];
    if (v === undefined || v === null || v === '' || v === 0) continue;
    const n = Number(v);
    if (!(Number.isInteger(n) && n >= 1)) fail(`${k.label}: нужно целое число больше нуля`);
    if (n > k.max) fail(`${k.label}: за раз — не больше ${k.max.toLocaleString('ru-RU')}`);
    out[k.id] = n;
  }
  if (r.pick && (r.pick.n || r.pick.rarity)) {
    const n = Number(r.pick.n ?? 1);
    if (!Object.hasOwn(RARITY, String(r.pick.rarity))) fail('Тянка на выбор: выбери редкость');
    if (!(Number.isInteger(n) && n >= 1 && n <= KIND.pick.max)) fail(`Тянка на выбор: от 1 до ${KIND.pick.max}`);
    out.pick = { rarity: String(r.pick.rarity), n };
  }
  return Object.keys(out).length ? out : null;
}

// Письма игрока: личные и «всем» (кто был в игре при отправке или с галочкой «и новым»), не отозванные и не истёкшие.
const VISIBLE = `FROM mail m LEFT JOIN mail_state s ON s.mail_id = m.id AND s.user_id = ?
  WHERE (m.to_id = ? OR (m.to_id IS NULL AND (m.new_too = 1 OR m.created_at >= ?))) AND m.revoked_at IS NULL AND m.expires_at > ?`;
const visibleArgs = (u, now) => [u.id, u.id, u.createdAt || 0, now];

// Письмо для клиента. Приглашение в гильдию (kind 'ginv', 22.11.2026) — без награды; что за гильдия и можно ли вступить,
// дописывает guild-invite.js (attachInvites) полем invite — только тем, кому гильдии открыты.
export function letterView(m, u) {
  const en = u.lang === 'en' && m.title_en, reward = readJson(m.reward);
  // подарок соклановца (19.11.2026), подарок за звёзды (20.11.2026) и приглашение в гильдию (22.11.2026) — от имени
  // игрока, остальные письма — от команды игры
  const from = (reward?.gift || m.kind === 'ginv') && m.from_nick ? m.from_nick : u.lang === 'en' ? MAIL.fromEn : MAIL.from;
  return {
    id: m.id, at: m.created_at, expiresAt: m.expires_at, personal: m.to_id !== null,
    raw: { title: en ? m.title_en : m.title, body: en ? (m.body_en || m.body) : m.body, from },
    reward, read: !!m.read_at, claimed: !!m.claimed_at,
    // забрать сейчас нельзя (премиум-пропуск, а премиум этого сезона уже есть) — почему; подарок ждёт следующего сезона
    ...(reward && !m.claimed_at && claimBlock(u, reward) ? { wait: claimBlock(u, reward) } : {}),
  };
}

// Для профиля (me.mail): сколько писем ждут — не прочитаны или с незабранной наградой; newest — самое новое непрочитанное
// (клиент показывает плашку «Новое письмо» один раз; подарок — gift: плашка «Тебе подарок», в нём — коробка).
// Приглашение в гильдию (22.11.2026) ждёт, пока не прочитано (награды в нём нет); самое новое — invite: true, если гильдии
// игроку открыты (invites).
export function mailBrief(db, u, now, { invites = false } = {}) {
  const r = db.prepare(`SELECT COUNT(*) AS n, SUM(s.read_at IS NULL) AS unread, SUM(m.reward IS NOT NULL AND s.claimed_at IS NULL) AS rewards ${VISIBLE}
    AND (s.read_at IS NULL OR (m.reward IS NOT NULL AND s.claimed_at IS NULL))`).get(...visibleArgs(u, now));
  const top = r.unread ? db.prepare(`SELECT m.id, m.title, m.title_en, m.reward, m.from_nick, m.kind ${VISIBLE} AND s.read_at IS NULL ORDER BY m.id DESC LIMIT 1`).get(...visibleArgs(u, now)) : null;
  const gift = top && readJson(top.reward)?.gift ? { from: top.from_nick || '', pack: readJson(top.reward).pack || null } : null;
  return { n: r.n || 0, unread: r.unread || 0, rewards: r.rewards || 0,
    top: top ? { id: top.id, raw: u.lang === 'en' && top.title_en ? top.title_en : top.title, ...(gift ? { gift } : {}),
      ...(invites && top.kind === 'ginv' ? { invite: true } : {}) } : null };
}

export function mailList(db, u, now) {
  const rows = db.prepare(`SELECT m.*, s.read_at, s.claimed_at ${VISIBLE} ORDER BY m.id DESC LIMIT ${MAIL.list}`).all(...visibleArgs(u, now));
  return { list: rows.map((m) => letterView(m, u)) };
}

function stateOf(db, u, id) {
  return db.prepare('SELECT read_at, claimed_at FROM mail_state WHERE user_id = ? AND mail_id = ?').get(u.id, id) || null;
}
// Письмо игрока по номеру — только видимое ему (своё или «всем», не отозвано, срок не вышел); иначе отказ.
// Снаружи — ответ на приглашение в гильдию (guild-invite.js answerInvite).
export function findLetter(db, u, id, now) {
  if (!(Number.isSafeInteger(id) && id > 0)) fail('Нет такого письма');
  return db.prepare(`SELECT m.*, s.read_at, s.claimed_at ${VISIBLE} AND m.id = ?`).get(...visibleArgs(u, now), id) || fail('Письмо не найдено или срок вышел');
}

export function mailRead(db, u, id, now) {
  const m = findLetter(db, u, Number(id), now);
  if (!m.read_at) db.prepare('INSERT INTO mail_state (user_id, mail_id, read_at) VALUES (?, ?, ?) ON CONFLICT(user_id, mail_id) DO UPDATE SET read_at = COALESCE(read_at, excluded.read_at)').run(u.id, m.id, now);
  return { ok: true };
}

// Можно ли забрать награду сейчас: премиум-пропуск в подарок — только если премиума этого сезона у игрока ещё нет
// (иначе он пропал бы зря: письмо ждёт следующего сезона). Остальное забирается всегда.
function claimBlock(u, r) {
  if (r?.pass && u.season?.premium) return 'Премиум-пропуск этого сезона у тебя уже есть — забери подарок в следующем сезоне';
  return null;
}

// выдать награду письма (u меняется, сохраняет вызывающий); тянки на выбор — наградами «на выбор», как у остальных.
// src — источник награды «на выбор»: у подарка за звёзды — mail-<номер письма> (возврат звёзд снимает невыбранную тянку
// именно этого подарка)
function grantMail(db, u, r, now, src = 'mail') {
  const got = grant(u, { iskry: r.iskry, essence: r.essence, ticketsVerse: r.ticketsVerse, ticketsStd: r.ticketsStd }, 'mail');
  // pick.verse — тянки только этого верса (подарок набора акции «Дары Тейвата», 03.12.2026: payments.js giftReward)
  if (r.pick) got.picks = grant(u, { pick: { rarity: r.pick.rarity, full: true, ...(r.pick.verse && VERSE[r.pick.verse] ? { verse: r.pick.verse } : {}) } }, src, r.pick.n).picks;
  // вещь — подарок соклановца из магазина гильдии (19.11.2026)
  if (r.item && isItemKind(r.item.kind) && isItemQ(r.item.q)) { addItem(u, r.item.kind, r.item.q, 1); got.items = [{ kind: r.item.kind, q: r.item.q }]; }
  // подарок за звёзды (20.11.2026, payments.js giftReward): стартовый набор — автобой навсегда и набор больше не в продаже;
  // «Блеск» — дни сверх уже оплаченных и сразу бонус дня; премиум-пропуск — этого сезона
  if (r.starter) { u.purchases.starter = true; got.autoBattle = true; }
  if (r.deal && r.pack) { (u.purchases.deals ||= {})[r.pack] = r.parts || true; got.deal = true; } // набор акции недели — один на игрока (у конструктора — какие части)
  if (r.looks) got.looks = grantLooks(u, r.looks); // украшения акции «Сладкая тьма» (26.11.2026, game/looks.js)
  if (r.nySpins > 0) got.nySpins = nyAddTickets(u, r.nySpins, now); // новогодняя акция и вращения в подарок (14.12.2026)
  if (r.skin && Object.hasOwn(SKINS, r.skin)) got.skin = grantSkin(u, r.skin); // наряд в подарок (14.12.2026, game/skins.js)
  if (r.subDays > 0) {
    const base = Math.max(now, u.sub?.until || 0);
    u.sub = { ...(u.sub || {}), until: base + r.subDays * 86400e3 };
    got.sub = u.sub.until;
    got.subDays = r.subDays;
    const d = subDaily(u, now);
    if (d) { got.iskry = (got.iskry || 0) + d.iskry; got.ticketsStd = (got.ticketsStd || 0) + d.ticketsStd; }
  }
  if (r.pass) { ensureSeason(db, u, now); u.season.premium = true; got.pass = true; }
  if (r.pack) got.pack = r.pack;
  return got;
}
function claimOne(db, u, m, now) {
  const r = readJson(m.reward);
  if (!r) fail('В этом письме нет награды');
  if (m.claimed_at || stateOf(db, u, m.id)?.claimed_at) fail('Награда уже получена');
  const why = claimBlock(u, r);
  if (why) fail(why);
  db.prepare('INSERT INTO mail_state (user_id, mail_id, read_at, claimed_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, mail_id) DO UPDATE SET claimed_at = excluded.claimed_at, read_at = COALESCE(read_at, excluded.read_at)')
    .run(u.id, m.id, now, now);
  return grantMail(db, u, r, now, r.pack ? `mail-${m.id}` : 'mail');
}

export function mailClaim(db, u, id, now) {
  const m = findLetter(db, u, Number(id), now);
  return { got: claimOne(db, u, m, now) };
}

// «Забрать всё»: все незабранные награды из видимых писем, итог — одной суммой
export function mailClaimAll(db, u, now) {
  // подарок, который сейчас не забрать (премиум-пропуск при премиуме этого сезона), остаётся ждать — остальное забирается
  const rows = db.prepare(`SELECT m.*, s.read_at, s.claimed_at ${VISIBLE} AND m.reward IS NOT NULL AND s.claimed_at IS NULL ORDER BY m.id`).all(...visibleArgs(u, now))
    .filter((m) => !claimBlock(u, readJson(m.reward)));
  if (!rows.length) fail('Нечего забирать');
  const sum = { iskry: 0, essence: 0, ticketsVerse: 0, ticketsStd: 0, picks: [], items: [], packs: [] };
  for (const m of rows) {
    const g = claimOne(db, u, m, now);
    for (const k of ['iskry', 'essence', 'ticketsVerse', 'ticketsStd']) sum[k] += g[k] || 0;
    if (g.picks) sum.picks.push(...g.picks);
    if (g.items) sum.items.push(...g.items);
    if (g.pack) sum.packs.push(g.pack);
    for (const k of ['autoBattle', 'pass']) if (g[k]) sum[k] = true;
    if (g.sub) { sum.sub = g.sub; sum.subDays = (sum.subDays || 0) + g.subDays; }
  }
  return { got: sum, n: rows.length };
}

// Подарок вещи от соклановца (19.11.2026, магазин гильдии): письмо одному игроку от имени дарителя, внутри — вещь
// (награда { item: { kind, q }, gift: true }); срок — как у писем команды
const ITEM_EN = { ear: 'Earrings', cape: 'Cape', neck: 'Necklace', shoes: 'Heels' };
export function sendGiftMail(db, from, to, item, guildName, now) {
  const pct = `+${Math.round(ITEMS.pct[item.q - 1] * 100)}%`;
  const title = clean(`Подарок от ${from.nick}`, MAIL.title), titleEn = clean(`A gift from ${from.nick}`, MAIL.title);
  const body = clean(`Подарок из магазина гильдии «${guildName}»: ${itemName(item.kind, item.q)}. Забери — вещь появится в «Вещах» коллекции.`, MAIL.body);
  const bodyEn = clean(`A gift from the "${guildName}" guild shop: ${ITEM_EN[item.kind] || item.kind} ${pct}. Claim it — the item goes to Items in your collection.`, MAIL.body);
  const r = db.prepare(`INSERT INTO mail (to_id, title, body, title_en, body_en, reward, from_id, from_nick, created_at, expires_at, new_too)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(to.id, title, body, titleEn, bodyEn, JSON.stringify({ item: { kind: item.kind, q: item.q }, gift: true }),
    from.id, from.nick || null, now, now + MAIL.days * 86400e3);
  return Number(r.lastInsertRowid);
}

// Подарок за звёзды (20.11.2026, payments.js grantGift): письмо одному игроку от имени покупателя, в награде — набор из
// магазина (giftReward: { gift: true, pack, iskry?, pick?, starter?, subDays?, pass?, ticketsVerse?, essence?, looks?, deal?,
// item? }); забирает получатель сам.
// Письмо не сгорает (MAIL.paidDays). Текст — на двух языках в самом письме, как у подарка соклановца (строки — в
// tools/i18n-server-skip.txt). Возвращает номер письма.
const GIFT_WHAT = {
  starter: ['стартовый набор', 'the starter pack'],
  sub: [`«Блеск» на ${SUB.days} дней`, `Shine for ${SUB.days} days`], // SUB.days — 30: срок подписки Telegram
  pass: ['премиум-пропуск сезона', 'the season premium pass'],
};
const fmtRu = (n) => Number(n).toLocaleString('ru-RU'), fmtEn = (n) => Number(n).toLocaleString('en-US');
// качество вещи словом (вещь в подарке набора «Дары Тейвата», 04.12.2026): +4% бронза, +7% серебро, +10% золото
const ITEM_Q = [['бронзовая', 'bronze'], ['серебряная', 'silver'], ['золотая', 'gold']];
export function sendPackGift(db, from, to, p, reward, now) {
  const kind = p.once ? 'starter' : p.sub ? 'sub' : p.pass ? 'pass' : p.deal ? 'deal' : null;
  // набор акции недели (20.11.2026) — по названию; английское — из словаря сервера (server/i18n-en.js)
  // вращения рулетки и наряд в подарок (новогодний ивент, 14.12.2026)
  const sk = p.skin ? SKINS[p.skin] : null;
  const [whatRu, whatEn] = kind === 'deal' ? [`«${p.name}»`, `the “${tr(p.name, 'en')}”`] : kind ? GIFT_WHAT[kind]
    : p.nyTickets ? [`${fmtRu(p.nyTickets)} ${plural(p.nyTickets, 'вращение', 'вращения', 'вращений')} рулетки подарков`, `${fmtEn(p.nyTickets)} gift roulette ${p.nyTickets === 1 ? 'spin' : 'spins'}`]
    : sk ? [`наряд «${sk.name}»`, `the “${tr(sk.name, 'en')}” outfit`]
    : [`${fmtRu(p.iskry)} ${plural(p.iskry, 'искру', 'искры', 'искр')}`, `${fmtEn(p.iskry)} sparks`];
  const rarity = RARITY[p.pick?.rarity]?.label || '';
  const n = p.picks || 1;
  // тянки только одного верса (акция «Дары Тейвата», 03.12.2026): «3 Mythic из «Геншин Импакт» на выбор»
  const vRu = p.pick?.verse && VERSE[p.pick.verse] ? VERSE[p.pick.verse].name : '';
  const vEn = vRu ? tr(vRu, 'en') : '';
  // «Дары Тейвата» (04.12.2026): тянки верса, вещь и украшения; вещь выпала при оплате подарка (payments.js giftReward) —
  // письмо её называет: «золотая вещь «Серьги +10%»»
  const it = reward?.item && isItemKind(reward.item.kind) && isItemQ(reward.item.q) ? reward.item : null;
  const [qRu, qEn] = it ? ITEM_Q[it.q - 1] : ['', ''];
  const kRu = it ? ITEMS.kinds[it.kind].name : '', pct = it ? Math.round(ITEMS.pct[it.q - 1] * 100) : 0;
  const [hintRu, hintEn] = kind === 'deal' && p.looks && vRu && it
    ? [`Внутри — ${n} ${rarity} из «${vRu}» на выбор, ${fmtRu(p.iskry || 0)} искр, ${fmtRu(p.ticketsVerse || 0)} круток баннера, ${fmtRu(p.essence || 0)} эссенции, ${qRu} вещь «${kRu} +${pct}%» и пять украшений навсегда: рамка профиля, титул «${TITLES[p.looks.title] || ''}», фон профиля, витрина и живые эмодзи. Тянок выберешь, когда заберёшь, украшения наденешь в окне «Профиль».`,
      `Inside: ${n} ${vEn} ${rarity} waifus of your choice, ${fmtEn(p.iskry || 0)} sparks, ${fmtEn(p.ticketsVerse || 0)} banner pulls, ${fmtEn(p.essence || 0)} essence, a ${qEn} item “${tr(kRu, 'en')} +${pct}%” and five cosmetics forever: a profile frame, the “${tr(TITLES[p.looks.title] || '', 'en')}” title, a profile background, a showcase and animated emotes. You'll pick the waifus when you claim it; put the cosmetics on in the Profile window.`]
    : kind === 'deal' && p.looks && p.essence // набор с украшениями (акция «Сладкая тьма», 26.11.2026)
    ? [`Внутри — ${fmtRu(p.iskry || 0)} искр, ${fmtRu(p.essence)} эссенции и пять украшений навсегда: рамка профиля, титул «${TITLES[p.looks.title] || ''}», фон профиля, витрина и живые эмодзи. Надень их в окне «Профиль».`,
      `Inside: ${fmtEn(p.iskry || 0)} sparks, ${fmtEn(p.essence)} essence and five cosmetics forever: a profile frame, the “${tr(TITLES[p.looks.title] || '', 'en')}” title, a profile background, a showcase and animated emotes. Put them on in the Profile window.`]
    : kind === 'deal' && p.looks
    ? [`Внутри — ${fmtRu(p.iskry || 0)} искр и пять украшений навсегда: рамка профиля, титул «${TITLES[p.looks.title] || ''}», фон профиля, витрина и живые эмодзи. Надень их в окне «Профиль».`,
      `Inside: ${fmtEn(p.iskry || 0)} sparks and five cosmetics forever: a profile frame, the “${tr(TITLES[p.looks.title] || '', 'en')}” title, a profile background, a showcase and animated emotes. Put them on in the Profile window.`]
    // новогодние акции (14.12.2026): состав разный — списком на обоих языках, вращения рулетки сверху (payments.js nyDealText)
    : kind === 'deal' && p.nySpins
    ? [`Внутри — ${nyDealText(p, 'ru')}.${p.pick ? ' Тянок выберешь, когда заберёшь.' : ''}`,
      `Inside: ${nyDealText(p, 'en')}.${p.pick ? " You'll pick the waifus when you claim it." : ''}`]
    // акция-конструктор (10.12.2026, deal-parts.js): p — набор из частей, которые оставил даритель; тянок в нём может не быть
    : kind === 'deal' && p.parts
    ? [`Внутри — ${partsText(p, 'ru')}.${p.pick ? ' Тянок выберешь, когда заберёшь.' : ''}`,
      `Inside: ${partsText(p, 'en')}.${p.pick ? " You'll pick the waifus when you claim it." : ''}`]
    : kind === 'deal' && vRu
    ? [`Внутри — ${n > 1 ? `${n} ` : ''}${rarity} из «${vRu}» на выбор, ${fmtRu(p.iskry)} искр, ${fmtRu(p.ticketsVerse)} круток баннера и ${fmtRu(p.essence || 0)} эссенции. Тянок выберешь, когда заберёшь.`,
      `Inside: ${n > 1 ? `${n} ${vEn} ${rarity} waifus` : `a ${vEn} ${rarity}`} of your choice, ${fmtEn(p.iskry)} sparks, ${fmtEn(p.ticketsVerse)} banner pulls and ${fmtEn(p.essence || 0)} essence. You'll pick the waifus when you claim it.`]
    : kind === 'deal'
    ? [`Внутри — ${n > 1 ? `${n} ` : ''}${rarity} на выбор, ${fmtRu(p.iskry)} искр, ${fmtRu(p.ticketsVerse)} круток баннера и ${fmtRu(p.essence || 0)} эссенции. Тянок выберешь, когда заберёшь.`,
      `Inside: ${n > 1 ? `${n} ${rarity} waifus` : `a ${rarity}`} of your choice, ${fmtEn(p.iskry)} sparks, ${fmtEn(p.ticketsVerse)} banner pulls and ${fmtEn(p.essence || 0)} essence. You'll pick the waifus when you claim it.`]
    : kind === 'starter' // с 25.11.2026 — ещё 30 круток баннера
    ? [`Внутри — ${rarity} на выбор, ${fmtRu(p.iskry)} искр, ${fmtRu(p.ticketsVerse || 0)} круток баннера и автобой навсегда. Тянку выберешь, когда заберёшь.`,
      `Inside: a ${rarity} of your choice, ${fmtEn(p.iskry)} sparks, ${fmtEn(p.ticketsVerse || 0)} banner pulls and Auto battle forever. You'll pick the waifu when you claim it.`]
    : kind === 'sub'
      // крутки в день — числом (25.11.2026: их стало 2, было «и крутка»)
      ? [`Каждый день — ${fmtRu(SUB.dailyIskry)} искр и ${SUB.dailyStd} ${plural(SUB.dailyStd, 'крутка', 'крутки', 'круток')}, второй сундук дня, +${SUB.extraWins} наградных побед и ещё один сундук подиума. Дни прибавятся к «Блеску», если он уже есть.`,
        `Every day: ${fmtEn(SUB.dailyIskry)} sparks and ${SUB.dailyStd === 1 ? 'a pull' : `${SUB.dailyStd} pulls`}, a second daily chest, +${SUB.extraWins} rewarded wins and one more podium chest. The days add up if you already have Shine.`]
      : kind === 'pass'
        ? ['Премиум-награды на всех уровнях пропуска — того сезона, в котором заберёшь.', 'Premium rewards on every pass tier — for the season in which you claim it.']
        : p.nyTickets ? ['Забери — вращения появятся в рулетке подарков новогоднего ивента.', 'Claim it — the spins go to the New Year gift roulette.']
        : sk ? ['Забери — наряд надевается в карточке тянки.', 'Claim it — put the outfit on in the waifu’s card.']
        : ['Забери — искры сразу придут в кошелёк.', 'Claim it — the sparks go straight to your wallet.'];
  const nick = from.nick || '';
  const title = clean(`Подарок от ${nick}`, MAIL.title), titleEn = clean(`A gift from ${nick}`, MAIL.title);
  const body = clean(`${nick} дарит тебе ${whatRu}.\n${hintRu}`, MAIL.body), bodyEn = clean(`${nick} gives you ${whatEn}.\n${hintEn}`, MAIL.body);
  const r = db.prepare(`INSERT INTO mail (to_id, title, body, title_en, body_en, reward, from_id, from_nick, created_at, expires_at, new_too)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`).run(to.id, title, body, titleEn, bodyEn, JSON.stringify(reward),
    from.id, from.nick || null, now, now + MAIL.paidDays * 86400e3);
  return Number(r.lastInsertRowid);
}

// Ждёт ли игрока в почте подарок этого набора (не забран, не отозван): пока ждёт, стартовый набор и премиум-пропуск ему
// не купить и не подарить ещё раз (payments.js packsView, giftBlock)
export function giftWaiting(db, toId, packId, now = Date.now()) {
  return !!db.prepare(`SELECT 1 FROM mail m LEFT JOIN mail_state s ON s.mail_id = m.id AND s.user_id = m.to_id
    WHERE m.to_id = ? AND m.revoked_at IS NULL AND m.expires_at > ? AND s.claimed_at IS NULL AND json_extract(m.reward, '$.pack') = ? LIMIT 1`).get(toId, now, packId);
}

// Приглашение в гильдию (22.11.2026, game/guild-invite.js sendInvite): письмо одному игроку от имени позвавшего (глава или
// заместитель — role), без награды: в «Забрать всё» и в счёт наград оно не идёт, ждёт, пока не прочитано. Срок — days дней.
// Текст — на двух языках в самом письме, как у подарков (строки — в tools/i18n-server-skip.txt); имя гильдии — в тексте как
// есть (письмо отдаётся полем raw). Кнопки «Вступить» и «Нет» и живое состояние гильдии — поле invite (attachInvites).
// Возвращает номер письма.
export function sendInviteMail(db, from, to, g, role, days, now) {
  const nick = from.nick || '';
  const title = clean(`Приглашение в гильдию «${g.name}»`, MAIL.title), titleEn = clean(`An invite to the guild “${g.name}”`, MAIL.title);
  const left = `${days} ${plural(days, 'день', 'дня', 'дней')}`, leftEn = `${days} ${days === 1 ? 'day' : 'days'}`;
  const body = clean(role === 'leader'
    ? `Глава ${nick} зовёт тебя в гильдию «${g.name}». Вступить можно прямо из письма — приглашение ждёт ${left}.`
    : `Заместитель главы ${nick} зовёт тебя в гильдию «${g.name}». Вступить можно прямо из письма — приглашение ждёт ${left}.`, MAIL.body);
  const bodyEn = clean(`${role === 'leader' ? 'Guild leader' : 'Deputy leader'} ${nick} invites you to the guild “${g.name}”. You can join right from this letter — the invite waits for ${leftEn}.`, MAIL.body);
  const r = db.prepare(`INSERT INTO mail (to_id, title, body, title_en, body_en, reward, from_id, from_nick, created_at, expires_at, new_too, kind)
    VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, 'ginv')`).run(to.id, title, body, titleEn, bodyEn, from.id, from.nick || null, now, now + days * 86400e3);
  return Number(r.lastInsertRowid);
}
// Отозвать письмо (приглашение заменили новым — guild-invite.js): оно пропадает из почты
export const revokeLetter = (db, id, now) => db.prepare('UPDATE mail SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now, id).changes;
// Отметить прочитанным (ответ на приглашение — оно прочитано и отвечено)
export function markRead(db, uid, id, now) {
  db.prepare('INSERT INTO mail_state (user_id, mail_id, read_at) VALUES (?, ?, ?) ON CONFLICT(user_id, mail_id) DO UPDATE SET read_at = COALESCE(read_at, excluded.read_at)').run(uid, id, now);
}

// ---------- админка ----------
export function adminMailSend(db, admin, body, now, recipient) {
  const title = clean(body?.title, MAIL.title), text = clean(body?.body, MAIL.body);
  if (!title) fail('Впиши заголовок');
  if (!text) fail('Впиши текст письма');
  const titleEn = clean(body?.titleEn, MAIL.title) || null, textEn = clean(body?.bodyEn, MAIL.body) || null;
  const days = body?.days === undefined || body?.days === '' ? MAIL.days : Number(body.days);
  if (!(Number.isInteger(days) && days >= 1 && days <= MAIL.maxDays)) fail(`Срок — от 1 до ${MAIL.maxDays} дней`);
  const reward = mailReward(body?.reward);
  const toId = recipient ? recipient.id : null;
  const r = db.prepare(`INSERT INTO mail (to_id, title, body, title_en, body_en, reward, from_id, from_nick, created_at, expires_at, new_too)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(toId, title, text, titleEn, textEn, reward ? JSON.stringify(reward) : null,
    admin.id, admin.nick || null, now, now + days * 86400e3, !toId && body?.newToo ? 1 : 0);
  return { id: Number(r.lastInsertRowid), text: `письмо «${title}» ${toId ? 'игроку' : 'всем'}${reward ? ' с наградой' : ''}` };
}

export function adminMailRevoke(db, id, now) {
  const m = db.prepare('SELECT id, title, to_id, revoked_at FROM mail WHERE id = ?').get(Number(id)) || fail('Нет такого письма');
  if (m.revoked_at) fail('Письмо уже отозвано');
  db.prepare('UPDATE mail SET revoked_at = ? WHERE id = ?').run(now, m.id);
  return { to: m.to_id, text: `отозвано письмо «${m.title}»` };
}

// Отправленные письма: кому, награда, сколько игроков его могут видеть, прочитали и забрали. Приглашений в гильдию здесь
// нет (22.11.2026): их пишут игроки, гильдия — до GUILD.invite.perDay в день, и письма админов потерялись бы среди них.
export function adminMailView(db, now) {
  const rows = db.prepare(`SELECT m.*, u.nick AS to_nick,
      (SELECT COUNT(*) FROM mail_state s WHERE s.mail_id = m.id AND s.read_at IS NOT NULL) AS reads,
      (SELECT COUNT(*) FROM mail_state s WHERE s.mail_id = m.id AND s.claimed_at IS NOT NULL) AS claims
    FROM mail m LEFT JOIN users u ON u.id = m.to_id WHERE m.kind != 'ginv' ORDER BY m.id DESC LIMIT ${MAIL.admin}`).all();
  const users = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const before = db.prepare('SELECT COUNT(*) AS n FROM users WHERE COALESCE(created_at, 0) <= ?');
  return {
    kinds: MAIL_REWARDS, days: MAIL.days, maxDays: MAIL.maxDays, players: users,
    sent: rows.map((m) => ({
      id: m.id, at: m.created_at, expiresAt: m.expires_at, title: m.title, body: m.body, titleEn: m.title_en, bodyEn: m.body_en,
      reward: readJson(m.reward), to: m.to_id, toNick: m.to_nick || null, byNick: m.from_nick, newToo: !!m.new_too,
      revoked: !!m.revoked_at, expired: m.expires_at <= now,
      reach: m.to_id ? 1 : m.new_too ? users : before.get(m.created_at).n, reads: m.reads, claims: m.claims,
    })),
  };
}
