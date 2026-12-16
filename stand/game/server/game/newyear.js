// Новогодний ивент «12 огней» (14.12.2026; числа — NEWYEAR в config.js, клиент — public/newyear.js, README «Новогодний ивент»).
// Хозяин игры утвердил план (предложение Астры «12 огней» + свои правки) и сказал: «все 18 сделаем, начинай строить все».
// С 18.12.2026 00:00 МСК до 15.01.2027 00:00 МСК, главы — по пятницам (NEWYEAR.weeks).
//
// У игрока — u.ny:
//   snow — снежинки (валюта ивента), earned — заработано игрой за весь ивент (Путь Основательницы; траты не уменьшают),
//   lit — сколько огней гирлянды горит, litDay — день последнего огня (огонь — один в день), path — сколько наград Пути выдано,
//   tickets — купленные и подаренные вращения рулетки, pity — вращений с прошлой Основательницы, spins — всего вращений,
//   seen — сколько открыток просмотрено (метка на кнопке), raid — { total, wk: { неделя: очки }, chests: { неделя: сколько взято } },
//   tree — { гильдия: сколько ступеней ёлки взято }, d — счётчики дня (день — dayKey): box, win, battles, star, arena, gs, gg, to, raid,
//   done — ивент закрыт у игрока (остаток снежинок обменян на искры), news — что показать игроку один раз (подарок от согильдийки,
//   сундук рейда, итог ивента).
// Огонь гирлянды загорается сам, когда за день выполнено условие (сундук дня и одно из трёх: победа на арене, три боя без сдачи,
// новая звезда Бездны): хуки nyBox / nyArena / nyAbyss зовут из api.js и arena.js, итог — в ответе действия (res.ny).
// Рейд — бой как Испытание (battle.js trial), хранится в battles с meta.raid, итог считает finishRaid (зовёт arena.js finishBattle).
// Общая шкала рейда недели — meta ny_raid:<неделя>, лучшие за ивент — meta ny_raid_top. Ёлка гильдии — meta ny_tree:<гильдия>.

import crypto from 'node:crypto';
import { NEWYEAR, TRIALS, XP, SEASON, TITLES, dayKey, nyActive, nyWeekAt, nyClock } from '../config.js';
import { CARD, RAID_BOSSES } from '../cards.js';
import { getMeta, setMeta, loadUser, saveUser } from '../db.js';
import { createBattle, publicState } from './battle.js';
import { aiTurn } from './ai.js';
import { addTitle, addXp, bumpTask, cellsOf, fail, grant, grantFullCard, teamPower, unitOf } from './user.js';
import { ensureSlots } from './progress.js';
import { addPassPoints } from './season.js';
import { loadBattle, storeBattle, view } from './arena.js';
import { trialParams } from './trials.js';
import { addTokens } from './guild-loot.js';
import { memberOf } from './guild.js';

const NY = NEWYEAR;
const DAY = 86400e3;
// идёт ли ивент; номер недели (главы) — с нуля, до начала — -1 (часы ивента — config.js nyClock: на стенде можно заглянуть вперёд)
export const nyOn = (now = Date.now()) => nyActive(now);
export const nyWeekOf = (now = Date.now()) => nyWeekAt(now);
// сколько огней открыто к этому дню: по perWeek за каждую начавшуюся главу
export const lightsOpen = (now = Date.now()) => Math.min(NY.garland.lights, (nyWeekOf(now) + 1) * NY.garland.perWeek);

const BASE = { snow: 0, earned: 0, lit: 0, litDay: null, path: 0, tickets: 0, pity: 0, spins: 0, seen: 0, posts: 0 };
function ensure(u, now) {
  const day = dayKey(now);
  const n = (u.ny ||= {});
  for (const k in BASE) if (n[k] === undefined) n[k] = BASE[k];
  n.raid ||= { total: 0, wk: {}, chests: {} };
  n.tree ||= {};
  n.news ||= [];
  if (n.day !== day) { n.day = day; n.d = { box: false, win: 0, battles: 0, star: false, arena: 0, gs: 0, gg: 0, to: [], raid: 0 }; }
  return n;
}
const news = (n, x) => { n.news.push(x); if (n.news.length > 12) n.news.splice(0, n.news.length - 12); };

// Награда ивента: обычные поля — grant (user.js); свои — nySnow (снежинки, не заработанные: Путь не двигают), nyTickets (вращения),
// bg (фон профиля), gtok (жетоны гильдии), card (тянка целиком; повтор — в её звёзды), post (открытка — отметка; подарок в ней — при первом открытии, nyPost)
export function nyGrant(u, r, source) {
  const n = u.ny;
  const { nySnow, nyTickets, bg, gtok, card, post, ...rest } = r;
  const out = grant(u, rest, source);
  if (nySnow) { n.snow += nySnow; out.nySnow = nySnow; }
  if (nyTickets) { n.tickets += nyTickets; out.nyTickets = nyTickets; }
  if (bg) { const bgs = (u.profile.bgs ||= []); if (!bgs.includes(bg)) bgs.push(bg); out.bg = bg; }
  if (gtok) out.gtok = addTokens(u, gtok);
  if (card && CARD[card]) {
    const had = !!u.cards[card]?.u;
    grantFullCard(u, card, true); // не обменивается: награда за ивент
    out.card = card;
    if (had) out.dup = true;
  }
  if (post !== undefined) out.post = post;
  return out;
}

// Вращения рулетки, купленные за звёзды или пришедшие сверху акции (payments.js, mail.js): копятся у игрока. take — возврат
// звёзд: снимается, сколько ещё есть. u меняется, сохраняет вызывающий
export function nyAddTickets(u, k, now = Date.now()) {
  const n = ensure(u, now);
  const add = Math.max(0, Math.trunc(Number(k) || 0));
  n.tickets += add;
  return add;
}
export function nyTakeTickets(u, k, now = Date.now()) {
  const n = ensure(u, now);
  const t = Math.min(n.tickets, Math.max(0, Math.trunc(Number(k) || 0)));
  n.tickets -= t;
  return t;
}

// Снежинки, заработанные игрой: в баланс и в Путь Основательницы (выдаёт награды, до которых дошли). Возвращает выданное Путём
function earn(u, k, now) {
  const n = ensure(u, now);
  if (!(k > 0) || !nyOn(now)) return [];
  n.snow += k;
  n.earned += k;
  const got = [];
  while (n.path < NY.path.length && n.earned >= NY.path[n.path].at) {
    const step = NY.path[n.path];
    got.push({ at: step.at, reward: nyGrant(u, step.reward, `ny-path-${step.at}`) });
    n.path += 1;
  }
  return got;
}

// Огонь гирлянды: один в день, если выполнено условие дня и огонь уже открыт главой
function tryLight(u, now) {
  if (!nyOn(now)) return null;
  const n = ensure(u, now), d = n.d;
  if (n.litDay === n.day || n.lit >= lightsOpen(now)) return null;
  if (!(d.box && (d.win >= 1 || d.battles >= NY.garland.battles || d.star))) return null;
  const k = n.lit;
  n.lit += 1;
  n.litDay = n.day;
  const reward = nyGrant(u, NY.garland.rewards[k], `ny-light-${k + 1}`);
  const path = earn(u, NY.garland.snow[k], now);
  return { n: k + 1, reward, snow: NY.garland.snow[k], ...(path.length ? { path } : {}) };
}

// итог для ответа действия: сколько снежинок пришло, загорелся ли огонь, что выдал Путь; null — ничего
function result(snow, light, path) {
  if (!snow && !light && !path?.length) return null;
  return { snow: snow || 0, ...(light ? { light } : {}), ...(path?.length ? { path } : {}) };
}

// ---------- хуки игры ----------
// открыт сундук дня (api.js daily/box)
export function nyBox(u, now = Date.now()) {
  if (!nyOn(now)) return null;
  ensure(u, now).d.box = true;
  return result(0, tryLight(u, now));
}
// бой на арене закончен (arena.js finishBattle): win — победа, rewarded — победа с наградой (снежинки — за неё), gaveUp — сдался
export function nyArena(u, { win, rewarded, gaveUp }, now = Date.now()) {
  if (!nyOn(now)) return null;
  const n = ensure(u, now), d = n.d;
  if (!gaveUp) d.battles += 1;
  if (win) d.win += 1;
  let snow = 0, path = [];
  if (win && rewarded && d.arena < NY.snow.arenaWins) { d.arena += 1; snow = NY.snow.arenaWin; path = earn(u, snow, now); }
  return result(snow, tryLight(u, now), path);
}
// Бездна: mask — новые звёзды боя маской (abyss.js finishAbyss, res.abyss.fresh), снежинки — за каждую
export function nyAbyss(u, mask, now = Date.now()) {
  let fresh = 0;
  for (let m = Math.max(0, Math.trunc(Number(mask) || 0)); m; m >>= 1) fresh += m & 1;
  if (!nyOn(now) || !(fresh > 0)) return null;
  ensure(u, now).d.star = true;
  const snow = NY.snow.abyssStar * fresh;
  const path = earn(u, snow, now);
  return result(snow, tryLight(u, now), path);
}
// забрано задание дня (api.js task/claim)
export function nyTask(u, now = Date.now()) {
  if (!nyOn(now)) return null;
  const path = earn(u, NY.snow.task, now);
  return result(NY.snow.task, null, path);
}

// ---------- рулетка подарков ----------
const PRIZES = NY.roulette.prizes;
const TOP = PRIZES.find((p) => p.top);
const W10 = PRIZES.map((p) => Math.round(p.w * 10)); // шансы — целыми десятыми долями процента
const W_SUM = W10.reduce((a, b) => a + b, 0);
function roll() {
  let x = crypto.randomInt(W_SUM);
  for (let i = 0; i < PRIZES.length; i++) { if (x < W10[i]) return PRIZES[i]; x -= W10[i]; }
  return PRIZES[PRIZES.length - 1];
}
// body: { n: 1 | 10, pay: 'snow' | 'tickets' }. Результат решён здесь, клиент только крутит барабан к выпавшему (prize id)
export function nySpin(u, body = {}, now = Date.now()) {
  if (!nyOn(now)) fail('Ивент закончился');
  const n = ensure(u, now);
  const count = body.n === 10 ? 10 : 1;
  if (body.pay === 'tickets') {
    if (n.tickets < count) fail('Не хватает вращений');
    n.tickets -= count;
  } else {
    const cost = NY.roulette.snow * count;
    if (n.snow < cost) fail('Не хватает снежинок');
    n.snow -= cost;
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    n.pity = (n.pity || 0) + 1;
    n.spins += 1;
    const prize = n.pity >= NY.roulette.pity ? TOP : roll();
    if (prize.top) n.pity = 0;
    out.push({ id: prize.id, got: nyGrant(u, prize.reward, `ny-spin-${prize.id}`) });
  }
  return { results: out, ny: nyBrief(u, now) };
}

// ---------- ёлка гильдии ----------
const treeKey = (gid) => `ny_tree:${gid}`;
const treeOf = (db, gid) => { try { return JSON.parse(getMeta(db, treeKey(gid)) || 'null') || { n: 0, by: {} }; } catch { return { n: 0, by: {} }; } };
const treeLevel = (n) => NY.tree.levels.filter((l) => n >= l.at).length;
// Подарок согильдийке: body.to — её id. Даритель и получатель — снежинки (у получателя — не больше NY.tree.got засчитанных в день),
// игрушка на ёлку гильдии. Одной и той же — один подарок в день
export function nyGift(db, u, body = {}, now = Date.now()) {
  if (!nyOn(now)) fail('Ивент закончился');
  const me = memberOf(db, u.id) || fail('Подарки дарят согильдийцам — вступи в гильдию');
  if (now - me.joined_at < NY.tree.days * DAY) fail('Дарить подарки можно со вторых суток в гильдии');
  const to = typeof body.to === 'number' || (typeof body.to === 'string' && /^\d{1,15}$/.test(body.to)) ? Number(body.to) : NaN;
  if (!Number.isSafeInteger(to) || to === u.id) fail('Выбери согильдийку');
  const them = memberOf(db, to);
  if (!them || them.guild_id !== me.guild_id) fail('Этот игрок не в твоей гильдии');
  const n = ensure(u, now), d = n.d;
  if (d.gs >= NY.tree.sent) fail('Сегодня ты уже отправила все подарки — новые в 00:00 МСК');
  if (d.to.includes(to)) fail('Ей ты сегодня уже дарила');
  const t = loadUser(db, to) || fail('Игрок не найден');
  d.gs += 1;
  d.to.push(to);
  const path = earn(u, NY.snow.giftSent, now);
  const tn = ensure(t, now);
  let counted = false;
  if (tn.d.gg < NY.tree.got) { tn.d.gg += 1; earn(t, NY.snow.giftGot, now); counted = true; }
  news(tn, { k: 'gift', from: u.nick, snow: counted ? NY.snow.giftGot : 0, at: now });
  saveUser(db, t);
  const tree = treeOf(db, me.guild_id);
  tree.n += 1;
  tree.by[u.id] = (tree.by[u.id] || 0) + 1;
  setMeta(db, treeKey(me.guild_id), JSON.stringify(tree));
  return { ok: true, snow: NY.snow.giftSent, ...(path.length ? { path } : {}), tree: treeView(db, u, now) };
}
// Ёлка гильдии для окна: игрушки, ступени (взята ли у меня), мои подарки сегодня, участницы (кому сегодня уже подарено)
export function treeView(db, u, now = Date.now()) {
  const me = memberOf(db, u.id);
  if (!me) return { guild: false };
  const n = ensure(u, now), d = n.d;
  const tree = treeOf(db, me.guild_id);
  const mine = tree.by[u.id] || 0;
  const taken = n.tree[me.guild_id] || 0;
  const members = db.prepare('SELECT user_id, joined_at FROM guild_members WHERE guild_id = ? AND user_id != ?').all(me.guild_id, u.id)
    .map((r) => { const x = loadUser(db, r.user_id); return x ? { id: x.id, nick: x.nick, ava: x.profile?.avatar || null, tgPhoto: x.tgPhoto?.v || null,
      seen: x.lastSeen || 0, given: d.to.includes(x.id) } : null; })
    .filter(Boolean).sort((a, b) => b.seen - a.seen);
  return { guild: true, n: tree.n, mine, minSent: NY.tree.minSent, sent: d.gs, maxSent: NY.tree.sent, canFrom: me.joined_at + NY.tree.days * DAY,
    levels: NY.tree.levels.map((l, i) => ({ at: l.at, reward: l.reward, reached: tree.n >= l.at, got: i < taken })),
    ready: Math.max(0, treeLevel(tree.n) - taken) > 0 && mine >= NY.tree.minSent, members };
}
// Забрать ступени ёлки, до которых гильдия дошла (если сама отправила не меньше minSent подарков)
export function treeClaim(db, u, now = Date.now()) {
  const me = memberOf(db, u.id) || fail('Ты не в гильдии');
  const n = ensure(u, now);
  const tree = treeOf(db, me.guild_id);
  if ((tree.by[u.id] || 0) < NY.tree.minSent) fail(`Ступени ёлки — тем, кто подарил не меньше ${NY.tree.minSent} подарков`);
  const lv = treeLevel(tree.n), taken = n.tree[me.guild_id] || 0;
  if (lv <= taken) fail('Новых ступеней пока нет');
  const got = [];
  for (let i = taken; i < lv; i++) got.push(nyGrant(u, NY.tree.levels[i].reward, `ny-tree-${NY.tree.levels[i].at}`));
  n.tree[me.guild_id] = lv;
  return { got, tree: treeView(db, u, now) };
}

// ---------- рейд ----------
export const raidBossOf = (now = Date.now()) => RAID_BOSSES[Math.max(0, Math.min(RAID_BOSSES.length - 1, nyWeekOf(now)))];
const raidKey = (k) => `ny_raid:${k}`;
const TOP_KEY = 'ny_raid_top';
// шкала недели — meta ny_raid:<неделя> (маленький объект: читать каждый раз дёшево и верно при любом числе процессов)
function raidState(db, k) {
  const key = raidKey(k);
  let s = null;
  try { s = JSON.parse(getMeta(db, key) || 'null'); } catch {}
  if (s && !(s.hp > 0)) s = null; // шкала очков до общей Харизмы (стенды до 15.12.2026) — неделя заново
  if (!s) {
    // Харизма босса на неделю: первая — pool из config.js; дальше — pool нового босса с поправкой по прошлой неделе: во сколько
    // раз быстрее (медленнее) расчёта (pool прошлого босса за NY.raid.days дней) его добивали, в пределах NY.raid.adapt
    const q = RAID_BOSSES[Math.min(k, RAID_BOSSES.length - 1)];
    let hp = q.pool;
    if (k > 0) {
      const p = raidState(db, k - 1), pq = RAID_BOSSES[Math.min(k - 1, RAID_BOSSES.length - 1)];
      const alive = Math.max(1, Math.min(7, ((p.doneAt || NY.weeks[k]) - NY.weeks[k - 1]) / DAY));
      const [lo, hi] = NY.raid.adapt;
      hp = q.pool * Math.max(lo, Math.min(hi, (p.dmg / alive) / (pq.pool / NY.raid.days)));
    }
    s = { hp: Math.max(10000, Math.round(hp / 10000) * 10000), dmg: 0, doneAt: null, n: 0, killer: null };
  }
  return s;
}
const saveRaid = (db, k, s) => setMeta(db, raidKey(k), JSON.stringify(s));
const topOf = (db) => { try { return JSON.parse(getMeta(db, TOP_KEY) || '[]'); } catch { return []; } };

// сила ударов босса под команду игрока (без ступеней — 15.12.2026: на границе ступени очки падали вдвое): Шарм ×atk×сила/ref)
export const raidAtk = (q, power) => q.atk * Math.max(NY.raid.atkMin, Math.min(NY.raid.atkMax, (power || 0) / NY.raid.ref));

// сундуки рейда, до которых дошла шкала этой недели (каждому, кто бил босса на этой неделе), — выдаются при следующем запросе игрока
function raidChests(db, u, now) {
  const n = ensure(u, now);
  const out = [];
  for (const wk of Object.keys(n.raid.wk)) {
    const k = Number(wk);
    if (!(n.raid.wk[wk] > 0)) continue;
    const s = raidState(db, k);
    const reached = NY.raid.chests.filter((c) => s.dmg >= s.hp * c.at).length;
    const taken = n.raid.chests[wk] || 0;
    for (let i = taken; i < reached; i++) {
      const c = NY.raid.chests[i];
      const got = nyGrant(u, c.reward, `ny-raid-${k}-${Math.round(c.at * 100)}`);
      out.push({ wk: k, at: c.at, got });
      // вся Харизма снята — к сундуку экран «Босс повержен всеми вместе!» (клиент): кто босс, сколько сняли все и за сколько
      // атак, кто добил и сколько сняла она сама (неделя к показу могла смениться — данные в новости, а не в окне рейда)
      const fell = c.at >= 1 ? { boss: RAID_BOSSES[Math.min(k, RAID_BOSSES.length - 1)].id, hp: s.hp, n: s.n, killer: s.killer?.nick || null, mine: n.raid.wk[wk] || 0 } : null;
      news(n, { k: 'chest', wk: k, at: c.at, got, t: now, ...(fell ? { fell } : {}) });
    }
    if (reached > taken) n.raid.chests[wk] = reached;
  }
  return out;
}

export function raidView(db, u, now = Date.now()) {
  const n = ensure(u, now), k = Math.max(0, nyWeekOf(now)), q = raidBossOf(now);
  const s = raidState(db, k);
  const top = topOf(db);
  const rank = top.findIndex((x) => x.id === u.id);
  // ступень — по силе основной команды сейчас (как в startRaid), а не по u.power: он пересчитывается не после каждой прокачки
  const ids = u.team?.ids || [];
  const power = ids.length === 5 && ids.every((id) => CARD[id] && u.cards[id]?.u) ? teamPower(ids.map((id) => unitOf(u, id))) : u.power || 0;
  return {
    on: nyOn(now), wk: k, ends: now + ((NY.weeks[k + 1] || NY.to) - nyClock(now)),
    boss: { id: q.id, name: q.name, verse: q.verse, rarity: q.rarity, role: q.role, style: q.style, move: q.move, rule: q.rule, tip: q.tip, verseBonus: TRIALS.verseBonus },
    next: RAID_BOSSES.slice(k + 1).map((b, i) => ({ id: b.id, name: b.name, verse: b.verse, from: NY.weeks[k + 1 + i] })),
    // общая Харизма босса: goal — вся, pts — снято всеми (клиент рисует их шкалой), done — повержен, killer — кто добил
    goal: s.hp, pts: s.dmg, done: s.dmg >= s.hp, killer: s.killer?.nick || null,
    chests: NY.raid.chests.map((c, i) => ({ at: c.at, reward: c.reward, reached: s.dmg >= s.hp * c.at, got: i < (n.raid.chests[k] || 0) })),
    mine: n.raid.wk[k] || 0, total: n.raid.total, left: Math.max(0, NY.raid.attacks - n.d.raid), attacks: NY.raid.attacks,
    power, top: top.slice(0, NY.raid.top), rank: rank >= 0 ? rank + 1 : null,
  };
}

// команда — из слота команд (body.slot) или основная; правило босса не ограничивает состав (у рейд-боссов правила только «обеим»)
function raidTeam(u, body) {
  let ids, captain;
  const slot = body.slot === undefined || body.slot === null ? null : Math.floor(Number(body.slot));
  if (slot !== null) {
    const s = ensureSlots(u)[slot];
    if (!s) fail('Этот слот команды пуст');
    ({ ids, captain } = s);
  } else ({ ids, captain } = u.team);
  if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || ids.some((id) => typeof id !== 'string')) fail('В команде должно быть 5 разных тянок');
  for (const id of ids) if (!CARD[id] || !u.cards[id]?.u) fail('Эта тянка ещё не открыта');
  if (!ids.includes(captain)) captain = ids[0];
  return { units: ids.map((id) => unitOf(u, id)), captain };
}

export function startRaid(db, u, body = {}, now = Date.now()) {
  if (!nyOn(now)) fail('Рейд идёт только во время новогоднего ивента');
  if (loadBattle(db, u.id)) fail('Сначала закончи текущий бой');
  const n = ensure(u, now);
  const k = Math.max(0, nyWeekOf(now)), q = raidBossOf(now);
  const s = raidState(db, k);
  if (s.dmg >= s.hp) fail('Босс этой недели уже повержен — новый придёт в пятницу в 00:00 МСК');
  if (n.d.raid >= NY.raid.attacks) fail('Атаки на сегодня кончились — новые в 00:00 МСК');
  const mine = raidTeam(u, body);
  const power = teamPower(mine.units);
  n.d.raid += 1; // атака тратится на старте: брошенный бой её не вернёт
  const state = createBattle({
    a: { name: u.nick, team: mine.units, captain: mine.captain },
    b: { name: q.name, team: [{ id: q.id, level: NY.raid.level, stars: NY.raid.stars, alt: 0 }], captain: q.id },
    seed: crypto.randomInt(2 ** 31), theme: null,
    // Шарм — злодея Испытаний ×atk×сила команды / ref (raidAtk): удары под силу этой команды
    trial: { queen: 0, hp: 1, dmg: trialParams(q, 1).dmg * raidAtk(q, power), move: q.move, rule: q.rule, verse: q.verse, verseBonus: TRIALS.verseBonus },
    cells: cellsOf(u),
  });
  // Харизма босса — общая на всю игру: в бою у него столько, сколько осталось после всех атак этой недели (добить можно и в бою)
  const boss = state.sides.B.units[0];
  boss.maxHp = s.hp;
  boss.hp = Math.max(1, s.hp - s.dmg);
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0,
      raid: { wk: k, boss: q.id, hp0: boss.hp },
      // для клиента бой рейда — бой с боссом (полоса босса, его приём): trial — как у Испытания, только без ступеней
      trial: { day: 0, queen: q.id, move: q.move, rule: q.rule, tip: q.tip, raid: true },
      opp: { kind: 'queen', id: null, name: q.name, trophies: 0, title: null, power, myPower: power } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B');
  const events = state.events.splice(0);
  storeBattle(db, b, now);
  return view(b, events, null, before);
}

// Итог рейда (arena.js finishBattle): урон — сколько общей Харизмы босса сняла эта атака (сдался — тоже в счёт, атака потрачена).
// Бой, начатый до общей Харизмы (15.12.2026, без hp0), — снятое за бой
export function finishRaid(db, u, b, now = Date.now()) {
  const st = b.state, R = b.meta.raid;
  const q = st.sides.B.units[0];
  const pts = Math.max(0, Math.round((R.hp0 ?? q.maxHp) - Math.max(0, q.hp)));
  const n = ensure(u, now);
  const gaveUp = st.reason === 'surrender';
  const res = { win: false, reason: st.reason, raid: { wk: R.wk, boss: R.boss, pts }, trophies: u.trophies, trophiesDelta: 0,
    iskry: 0, xp: 0, chest: null, newIsland: null };
  u.stats.raids = (u.stats.raids || 0) + 1;
  u.stats.skills += b.meta.skills;
  if (!gaveUp) {
    bumpTask(u, 'battles', 1);
    bumpTask(u, 'skills', b.meta.skills);
    addXp(u, XP.battle);
    res.xp = XP.battle;
    res.pass = SEASON.pass.points.battle;
    addPassPoints(u, res.pass);
  } else { res.pass = 0; res.noReward = true; }
  // общая Харизма босса той недели, где начат бой (начатый до пятницы и законченный после неё идёт прежнему боссу); добившая — killer
  const s = raidState(db, R.wk);
  const wasDone = s.dmg >= s.hp;
  s.dmg = Math.min(s.hp, s.dmg + pts);
  s.n += 1;
  if (!wasDone && s.dmg >= s.hp) { s.doneAt = nyClock(now); s.killer = { id: u.id, nick: u.nick }; }
  saveRaid(db, R.wk, s);
  n.raid.wk[R.wk] = (n.raid.wk[R.wk] || 0) + pts;
  n.raid.total += pts;
  // лучшие за ивент (для титула «Повелительница льда» в конце): держим 50 лучших
  const top = topOf(db).filter((x) => x.id !== u.id);
  top.push({ id: u.id, nick: u.nick, pts: n.raid.total });
  top.sort((a, c) => c.pts - a.pts);
  setMeta(db, TOP_KEY, JSON.stringify(top.slice(0, 50)));
  const snow = gaveUp ? 0 : NY.snow.raid;
  const path = snow ? earn(u, snow, now) : [];
  const chests = raidChests(db, u, now);
  res.raid.total = n.raid.total;
  res.raid.mine = n.raid.wk[R.wk];
  res.raid.goal = s.hp;
  res.raid.all = s.dmg;
  res.raid.fell = !wasDone && s.dmg >= s.hp; // эта атака добила босса
  res.raid.left = Math.max(0, NY.raid.attacks - n.d.raid);
  res.ny = result(snow, null, path);
  if (chests.length) res.raid.chests = chests;
  return res;
}

// ---------- для ответа me, ростера и окна ивента ----------
// коротко — каждый запрос: снежинки, огни, сегодняшний огонь, вращения, атаки рейда, новости (показать один раз)
export function nyBrief(u, now = Date.now()) {
  const t = nyClock(now);
  // за 3 дня до начала — анонс; после конца — пока итог (обмен снежинок) не показан
  if (!(t >= NY.from - 3 * DAY) || (t >= NY.to && (!u.ny || (u.ny.done && !u.ny.closed)))) return null;
  const n = ensure(u, now), d = n.d;
  return {
    on: nyOn(now), wk: nyWeekOf(now), snow: n.snow, earned: n.earned, lit: n.lit, open: lightsOpen(now), today: n.litDay === n.day,
    cond: { box: d.box, win: d.win >= 1, battles: Math.min(d.battles, NY.garland.battles), star: d.star }, path: n.path,
    tickets: n.tickets, pity: n.pity || 0, raidLeft: Math.max(0, NY.raid.attacks - d.raid), seen: n.seen || 0, posts: n.posts || 0,
    gifts: { sent: d.gs, max: NY.tree.sent }, news: n.news.length ? n.news : undefined, closed: n.closed || undefined,
  };
}
// новости показаны (клиент зовёт ny/seen) и открытки просмотрены
export function nySeen(u, body = {}, now = Date.now()) {
  const n = ensure(u, now);
  if (body.news) n.news = [];
  const k = Math.floor(Number(body.post));
  if (k >= 1 && k <= NY.cards.length) n.seen = Math.max(n.seen || 0, k);
  if (body.closed) delete n.closed;
  return { ny: nyBrief(u, now) };
}
// открытка главы: подарок внутри (15.12.2026, хозяин игры: «2 давай 10 круток баннера»). Открытка k (с нуля) пришла, когда горит её огонь (3-й, 6-й,
// 9-й, 12-й); подарок — NY.postGift при первом открытии, один раз (бит k в n.posts). Открыть снова — без подарка; после конца
// ивента взять можно, пока окно ивента видно (подарок уже заработан огнём)
export function nyPost(u, body = {}, now = Date.now()) {
  const n = ensure(u, now);
  const k = Math.floor(Number(body.k));
  if (!(k >= 0 && k < NY.cards.length)) fail('Нет такой открытки');
  if (n.lit < (k + 1) * NY.garland.perWeek) fail('Эта открытка ещё не пришла');
  let got = null;
  if (!(n.posts & (1 << k))) { got = nyGrant(u, NY.postGift, `ny-post-${k + 1}`); n.posts |= 1 << k; }
  n.seen = Math.max(n.seen || 0, k + 1);
  return { k, got, ny: nyBrief(u, now) };
}
// окно ивента: всё, что нужно гирлянде, Пути и рулетке (числа наград — из ростера, тут — состояние игрока)
export function nyView(db, u, now = Date.now()) {
  const n = ensure(u, now);
  return { ...nyBrief(u, now), pity: n.pity || 0, pityMax: NY.roulette.pity, spins: n.spins, raid: raidView(db, u, now), tree: treeView(db, u, now) };
}
// ростер: числа ивента для клиента (награды гирлянды, Путь, призы и шансы рулетки, открытки, способность капитана)
export const nyRoster = () => ({
  from: NY.from, to: NY.to, weeks: NY.weeks, cards: NY.cards, postGift: NY.postGift, garland: NY.garland, snow: NY.snow, path: NY.path,
  roulette: { snow: NY.roulette.snow, pity: NY.roulette.pity, prizes: PRIZES.map((p) => ({ id: p.id, w: p.w, reward: p.reward, top: !!p.top })) },
  captain: NY.captain, tree: NY.tree, raid: { attacks: NY.raid.attacks, chests: NY.raid.chests, top: NY.raid.top,
    bosses: RAID_BOSSES.map((b) => ({ id: b.id, name: b.name, verse: b.verse, move: b.move, rule: b.rule })) },
  leftover: NY.leftover, titles: { dawn: TITLES.nyDawn, ice: TITLES.nyIce },
});

// Каждый запрос игрока (api.js getOrCreate): сундуки рейда, до которых дошла шкала, пересчёт рейтинга подбора у капитана-Основательницы
// на границах ивента, а после конца — обмен остатка снежинок на искры и титул десятке лучших рейда (один раз)
export function nyTick(db, u, now = Date.now()) {
  if (!u.ny) return;
  if (nyOn(now)) { raidChests(db, u, now); return; }
  if (nyClock(now) < NY.to || u.ny.done) return;
  raidChests(db, u, now); // последние сундуки недели — до обмена
  const n = u.ny;
  const iskry = Math.floor((n.snow || 0) * NY.leftover);
  if (iskry > 0) u.iskry += iskry;
  const top = topOf(db).slice(0, NY.raid.top);
  const best = top.some((x) => x.id === u.id && x.pts > 0);
  if (best) addTitle(u, 'nyIce');
  n.closed = { snow: n.snow || 0, iskry, title: best ? TITLES.nyIce : null };
  n.snow = 0;
  n.done = true;
}
