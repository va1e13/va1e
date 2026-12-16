// Просьбы об осколках в чате гильдии (19.11.2026, разбор чата, п. 11 — хозяин игры выбрал «как запрос карт в Clash
// Royale»; числа — GUILD.req в config.js, README «Баланс»). Раз в everyHours часов участник просит осколки своей
// тянки Common или Rare, а по воскресеньям вместо них можно Epic — один раз за воскресенье (u.greqEpic — день по Москве,
// когда просил Epic; тратит ту же просьбу u.greq): в ленте встаёт карточка (guild_chat.kind = 'req'), висит hours часов. Остальные дарят
// по одному осколку нажатием — свободные осколки этой тянки (из наград — нет, как в обмене); один участник даёт в одну
// просьбу не больше perDonor, за день — не больше giveDay. Дарящему — искры по цене продажи осколка (RARITY.sell),
// просящему осколок приходит сразу (закрытая тянка открывается, как от крутки). Просить и дарить можно после первых
// days суток в гильдии. Состояние просьбы — в data сообщения: { card, need, got, by: { id: сколько }, until };
// изменилось — номер изменения карточки дальше (chatCard), клиенты забирают её опросом, как карточки вызовов.
import { GUILD, RARITY } from '../config.js';
import { CARD } from '../cards.js';
import { loadUser, saveUser } from '../db.js';
import { GameError, fail, freeShards, addShards } from './user.js';
import { myGuild, memberOf, chatPost, chatCard, chatRate, muteCheck, whoOf } from './guild.js';

const R = GUILD.req;
const HOUR = 3600e3, DAY = 86400e3;
// день по Москве — для предела подаренного за день и для воскресного Epic; день недели по Москве (0 — воскресенье)
const mskDay = (now) => Math.floor((now + 3 * HOUR) / DAY);
const mskDow = (now) => new Date(now + 3 * HOUR).getUTCDay();
const parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
const reason = (fn) => { try { fn(); return null; } catch (e) { if (e instanceof GameError) return e.message; throw e; } };

// когда игроку можно попросить снова (0 — уже можно); Epic тратит ту же просьбу
export const reqNext = (u) => (u.greq?.at ? u.greq.at + R.everyHours * HOUR : 0);
// можно ли попросить Epic прямо сейчас: сегодня день Epic (воскресенье по Москве), Epic сегодня ещё не просил, и
// просьба уже доступна (Epic — вместо обычной, «Вместо», 19.11.2026)
export const reqEpicOpen = (u, now = Date.now()) => mskDow(now) === R.epicDay && u.greqEpic !== mskDay(now) && now >= reqNext(u);
// сколько осколков игрок уже подарил сегодня
const givenToday = (u, now) => (u.greqGive?.d === mskDay(now) ? u.greqGive.n : 0);
const fresh = (m, now) => now - m.joined_at >= R.days * DAY;

// Попросить: body.card — id своей тянки (открытой или с осколками). Раз в everyHours часов — Common или Rare, в
// воскресенье вместо них — Epic (не чаще раза за воскресенье). В ответе — номер карточки, когда можно снова (next) и
// можно ли сейчас Epic (epic).
export function postReq(db, u, body, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  muteCheck(m, now); // просьба — тоже сообщение в чате
  if (!fresh(m, now)) fail('Просить осколки можно после первых суток в гильдии');
  const id = typeof body?.card === 'string' ? body.card : '';
  const c = Object.hasOwn(CARD, id) ? CARD[id] : null;
  if (!c) fail('Нет такой тянки');
  const need = R.need[c.rarity];
  if (!need) fail('Просить можно осколки Common, Rare и Epic');
  const epic = c.rarity === 'epic';
  if (epic && mskDow(now) !== R.epicDay) fail('Epic можно попросить только в воскресенье');
  if (epic && u.greqEpic === mskDay(now)) fail('Epic в это воскресенье уже просили');
  const next = reqNext(u);
  if (now < next) fail(`Новая просьба — через ${Math.ceil((next - now) / HOUR)} ч.`);
  const e = u.cards[id];
  if (!e || (!e.u && !(e.s > 0))) fail('Просить можно осколки только своих тянок');
  if (e.u && e.st >= 10) fail('Этой тянке осколки больше не нужны');
  chatRate(u, now);
  u.greq = { at: now }; // Epic — вместо обычной просьбы: тратит её же
  if (epic) u.greqEpic = mskDay(now);
  const msg = chatPost(db, g.id, u.id, { kind: 'req', data: { card: id, need, got: 0, by: {}, until: now + R.hours * HOUR } }, now);
  return { msg, next: reqNext(u), epic: reqEpicOpen(u, now) };
}

// Почему игрок u не может подарить в эту просьбу сейчас (null — может). d — data карточки, uid — кто просил.
function giveBlock(db, u, m, uid, d, now) {
  const c = CARD[d.card];
  if (!c) return 'Просьбы уже нет';
  if (uid === u.id) return 'Это твоя просьба';
  if (now >= d.until) return 'Просьба уже закрыта';
  if (d.got >= d.need) return 'Уже собрано';
  if (!m || !fresh(m, now)) return 'Дарить осколки можно после первых суток в гильдии';
  if ((d.by?.[u.id] || 0) >= R.perDonor[c.rarity]) return 'В эту просьбу больше дарить нельзя';
  if (givenToday(u, now) >= R.giveDay) return `На сегодня подарков хватит — предел ${R.giveDay} в день`;
  if (freeShards(u.cards[d.card]) < 1) return 'Свободных осколков этой тянки нет';
  return null;
}

// Подарить один осколок: body.id — номер карточки просьбы в чате. В ответе — её новый вид и сколько искр получено.
export function giveReq(db, u, body, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  const mid = Number(body?.id);
  const row = Number.isSafeInteger(mid) && mid >= 1 ? db.prepare("SELECT * FROM guild_chat WHERE id = ? AND guild_id = ? AND kind = 'req'").get(mid, g.id) : null;
  if (!row) fail('Просьбы уже нет');
  const d = parse(row.data);
  const why = giveBlock(db, u, m, row.user_id, d, now);
  if (why) fail(why);
  const owner = memberOf(db, row.user_id);
  if (!owner || owner.guild_id !== g.id) fail('Этого игрока уже нет в гильдии');
  const p = loadUser(db, row.user_id);
  if (!p) fail('Этого игрока уже нет в гильдии');
  // свободный осколок: списываются только они (привязанные остаются — freeShards их не считает)
  u.cards[d.card].s -= 1;
  const iskry = RARITY[CARD[d.card].rarity].sell;
  u.iskry += iskry;
  u.greqGive = { d: mskDay(now), n: givenToday(u, now) + 1 };
  addShards(p, d.card, 1);
  saveUser(db, p);
  const by = { ...(d.by || {}), [u.id]: (d.by?.[u.id] || 0) + 1 };
  chatCard(db, mid, { got: d.got + 1, by });
  return { iskry, req: reqView(db, u, row.user_id, { ...d, got: d.got + 1, by }, now), msg: mid };
}

// Вид карточки для игрока u: тянка, сколько собрано, кто дарил (ник и ава), открыта ли; mine — его просьба;
// can / why — может ли он подарить (почему нет), give — сколько искр за осколок, left — сколько ещё он может дать в неё.
export function reqView(db, u, uid, d, now = Date.now()) {
  const c = CARD[d.card];
  if (!c) return { s: 'gone' };
  const donors = Object.entries(d.by || {}).map(([id, n]) => { const p = Number(id) === u.id ? u : loadUser(db, Number(id)); return p ? { ...whoOf(p), n } : null; }).filter(Boolean);
  const s = d.got >= d.need ? 'done' : now >= d.until ? 'closed' : 'open';
  const v = { s, card: d.card, need: d.need, got: d.got, until: d.until, donors, mine: uid === u.id };
  if (s === 'open' && uid !== u.id) {
    const why = giveBlock(db, u, memberOf(db, u.id), uid, d, now);
    Object.assign(v, { can: !why, why, give: RARITY[c.rarity].sell, left: Math.max(0, R.perDonor[c.rarity] - (d.by?.[u.id] || 0)) });
  }
  return v;
}
