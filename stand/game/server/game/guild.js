// Гильдии, часть «а» (14.11.2026, docs/gildii.md): создание, вступление, роли, страница гильдии, прокачка.
// Гильдия — строка guilds, состав — guild_members (игрок состоит не больше чем в одной), заявки — guild_requests.
// У самого игрока в записи только guildLeftAt (когда вышел или был исключён — от него пауза GUILD.rejoinHours),
// guildOut (из каких гильдий и когда уходил за последние GUILD.rejoinSameDays дней — см. backUntil) и дневные
// счётчики очков в daily (gw — победы арены, gt — победы Испытаний, которые пошли в опыт гильдии).
// Игрок запроса (u) сохраняется в api.js в конце запроса: себя правим прямо в u, других — loadUser / saveUser здесь.
// Чат гильдии (14.11.2026) — в конце файла: сообщения в guild_chat, опрос новых по номеру, удаление, «непрочитанные».
// Обмен и дружеские бои — guild-trade.js и guild-duel.js, вещи — items.js, жетоны, сундук недели и лавка —
// guild-loot.js, битва гильдий — guild-war.js.

import { GUILD, ISLANDS, weekKey, prevWeekKey, plural } from '../config.js';
import { cleanChat } from './chat.js'; // чистка текста — общая с общим чатом (world-chat): чат гильдии и общий чат чистят одинаково
import { loadUser, saveUser, getMeta, setMeta } from '../db.js';
import { shownPhoto } from '../avatars.js';
import { fail, altArt, islandIndex, addTitle } from './user.js';
import { NICK_RE, BAD, titleName } from './progress.js';
import { dropTrades } from './guild-trade.js';
import { emoteOk } from './looks.js';

const ROLE_ORDER = { leader: 0, deputy: 1, member: 2 };
const REQ_MS = GUILD.requestDays * 86400e3;
const IDLE_MS = GUILD.leaderIdleDays * 86400e3;

export const guildLevel = (xp) => { let n = 1; GUILD.levels.forEach((need, i) => { if (xp >= need) n = i + 1; }); return n; };

// ---------- чтение ----------
export const memberOf = (db, uid) => db.prepare('SELECT * FROM guild_members WHERE user_id = ?').get(uid) || null;
export const guildRow = (db, id) => db.prepare('SELECT * FROM guilds WHERE id = ?').get(id) || null;
export const countOf = (db, gid) => db.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(gid).n;
const deputiesOf = (db, gid) => db.prepare("SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ? AND role = 'deputy'").get(gid).n;
const dataOf = (g) => { try { return JSON.parse(g.data) || {}; } catch { return {}; } };
// число из запроса: только целое положительное (NaN, дробь, массив — «не найдено»)
const toId = (x, what) => { const n = typeof x === 'number' || typeof x === 'string' ? Number(x) : NaN; if (!Number.isSafeInteger(n) || !(n >= 1)) fail(what); return n; };
const waitUntil = (u) => (u.guildLeftAt ? u.guildLeftAt + GUILD.rejoinHours * 3600e3 : 0);

// Возврат в ту же гильдию (16.11.2026, docs/gildii-mesyac.md §4.2). Состав битвы гильдий — снимок в момент её
// начала, а обычная пауза — сутки: слабых исключали за час до битвы и звали обратно, когда она началась. Теперь
// гильдия, которая начала битву, пока игрока в ней не было, закрыта для него на GUILD.rejoinSameDays дней от ухода;
// битвы за это время не было — он возвращается как обычно. Одинаково для вышедшего и исключённого: иначе слабые
// «выходили бы сами».
// u.guildOut — { номер гильдии: когда ушёл }, только уходы моложе этого срока. Список, а не одна запись: иначе
// запрет снимался бы прыжком через чужую гильдию (вошёл — вышел — и последним уходом числится уже она).
const SAME_MS = (GUILD.rejoinSameDays || 0) * 86400e3;
function noteOut(u, gid, now) {
  const out = {};
  for (const [k, at] of Object.entries(u.guildOut || {})) if (typeof at === 'number' && now - at < SAME_MS) out[k] = at;
  out[gid] = now;
  u.guildOut = out;
}
// До какого времени игроку u закрыта гильдия g (0 — открыта). Битва «началась без него», если её время начала позже
// его ухода: перед выходом и исключением api.js запускает warTick — уход после начала окна расписания всегда идёт
// уже после снимка состава. Гильдия создана позже ухода — это другая гильдия с тем же номером.
function backUntil(db, u, g, now) {
  const at = u.guildOut && Object.hasOwn(u.guildOut, g.id) ? u.guildOut[g.id] : 0;
  if (!(at > 0) || now >= at + SAME_MS || g.created_at > at) return 0;
  return db.prepare('SELECT 1 FROM guild_wars WHERE (a_id = ? OR b_id = ?) AND starts_at > ? AND starts_at <= ? LIMIT 1').get(g.id, g.id, at, now) ? at + SAME_MS : 0;
}
// Сколько осталось ждать: [число, в днях ли] — больше суток считаем днями, иначе часами. Сами фразы — целиком в
// месте отказа: словарь перевода (server/i18n-en.js) держит по строке на «дн.» и на «ч.»
export const leftOf = (ms) => (ms > 86400e3 ? [Math.ceil(ms / 86400e3), true] : [Math.max(1, Math.ceil(ms / 3600e3)), false]);

// Снять паузу после выхода или исключения — админка в игре («Снять паузу гильдии») и разовый шаг в game/reset.js.
// Снятие убирает и запреты на возврат в прежние гильдии; hasGuildWait — есть ли что снимать (пауза идёт или есть
// недавние уходы).
export const hasGuildWait = (u, now = Date.now()) => waitUntil(u) > now || Object.values(u.guildOut || {}).some((at) => now - at < SAME_MS);
export function clearGuildWait(u) {
  if (!u.guildLeftAt && !u.guildOut) return false;
  delete u.guildLeftAt;
  delete u.guildOut;
  return true;
}

// События журнала, которые идут ещё и в ленту чата тонкой строкой (19.11.2026, разбор чата, п. 6: «вступил, вышел,
// новый заместитель, новый уровень, битва началась и её итог»; до этого всё это было только в журнале в конце
// «Состава»). uid — о ком событие (строка ленты записана от его имени: у неё должен быть автор); без него — от главы.
const CHAT_EV = new Set(['join', 'leave', 'kick', 'up', 'down', 'leader', 'level', 'name', 'warStart', 'war', 'mute', 'unmute']);
function logEvent(db, g, e, uid = 0) {
  // данные — свежие из базы, а не из строки g: пока она лежала в памяти, data.gone мог пополниться (выход из гильдии
  // убирает карточку вызова из чата — chatDrop — и следом пишет сюда «вышел» строкой, загруженной до того)
  const d = dataOf(db.prepare('SELECT data FROM guilds WHERE id = ?').get(g.id) || g);
  d.log = [...(d.log || []), e].slice(-GUILD.logKeep);
  g.data = JSON.stringify(d);
  db.prepare('UPDATE guilds SET data = ? WHERE id = ?').run(g.data, g.id);
  if (GUILD.chat.events && CHAT_EV.has(e.t)) {
    const who = uid && db.prepare('SELECT 1 FROM users WHERE id = ?').get(uid) ? uid : g.leader_id;
    chatPost(db, g.id, who, { kind: 'ev', data: e }, e.at || Date.now());
  }
}
// запись в журнал гильдии по её номеру (битвы гильдий, guild-war.js); гильдии уже нет — ничего
export function logGuild(db, gid, e) {
  const g = guildRow(db, gid);
  if (g) logEvent(db, g, e);
}
// Данные гильдии (JSON в guilds.data) — поправить на месте: читаются свежими из базы, fn меняет их, запись — сразу.
// Снаружи — счёт битв гильдии (guild-war.js warRecordAdd); guildData — прочитать их у строки guilds.
export const guildData = (g) => dataOf(g);
export function setData(db, gid, fn) {
  const g = db.prepare('SELECT data FROM guilds WHERE id = ?').get(gid);
  if (!g) return null;
  const d = dataOf(g);
  fn(d);
  db.prepare('UPDATE guilds SET data = ? WHERE id = ?').run(JSON.stringify(d), gid);
  return d;
}

export function myGuild(db, u) {
  const m = memberOf(db, u.id);
  if (!m) fail('Ты не в гильдии');
  return { m, g: guildRow(db, m.guild_id) };
}
const needOfficer = (m) => { if (m.role === 'member') fail('Это могут только глава и заместители'); };
const needLeader = (m) => { if (m.role !== 'leader') fail('Это может только глава'); };
// своя гильдия, если игрок в ней глава или заместитель (приглашения письмом — guild-invite.js), иначе отказ
export function officerGuild(db, u) {
  const r = myGuild(db, u);
  needOfficer(r.m);
  return r;
}

// ---------- проверки того, что пришло в запросе ----------
function cleanName(db, raw, selfId = 0) {
  const name = String(typeof raw === 'string' ? raw : '').trim().replace(/\s+/g, ' ');
  if (!NICK_RE.test(name)) fail('Имя гильдии: 3–16 символов, буквы, цифры, пробел, _ . -');
  const low = name.toLowerCase();
  if (BAD.some((b) => low.includes(b))) fail('Такое имя нельзя');
  if (db.prepare('SELECT 1 FROM guilds WHERE name_key = ? AND id != ?').get(low, selfId)) fail('Гильдия с таким именем уже есть');
  return name;
}
function cleanAbout(raw) {
  const s = String(typeof raw === 'string' ? raw : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > GUILD.aboutMax) fail(`Описание — не длиннее ${GUILD.aboutMax} символов`);
  const low = s.toLowerCase();
  if (BAD.some((b) => low.includes(b))) fail('Такое описание нельзя');
  return s;
}
function cleanEmblem(raw) {
  const [shape, color, extra] = typeof raw === 'string' ? raw.split(':') : [];
  if (extra !== undefined || !GUILD.emblem.shapes.includes(shape) || !GUILD.emblem.colors.includes(color)) fail('Выбери значок гильдии');
  return `${shape}:${color}`;
}
const cleanEntry = (raw) => (typeof raw === 'string' && GUILD.entries.includes(raw) ? raw : fail('Выбери, как вступают в гильдию'));
const cleanMin = (raw) => { const n = typeof raw === 'number' ? raw : NaN; return ISLANDS.some((x) => x.from === n) ? n : fail('Порог трофеев — по границам островов'); };

// ---------- вид для клиента ----------
const brief = (p) => ({
  id: p.id, nick: p.nick, level: p.level, trophies: p.trophies, power: p.power,
  avatar: p.profile.avatar, photo: shownPhoto(p), avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0,
  title: titleName(p.profile.title), nickColor: !!p.profile.nickColor, frame: p.profile.frame || null,
  lastSeen: p.lastSeen, island: islandIndex(p.trophies),
});
const memberRow = (p, m, now) => ({ ...brief(p), role: m.role, joinedAt: m.joined_at, xp: m.xp, wxp: m.week === weekKey(now) ? m.wxp : 0,
  ...(m.muted_until > now ? { muted: m.muted_until } : {}) });
const head = (g, n) => ({
  id: g.id, name: g.name, emblem: g.emblem, about: g.about, entry: g.entry, minTrophies: g.min_trophies,
  level: g.level, xp: g.xp, xpFrom: GUILD.levels[g.level - 1], xpNext: GUILD.levels[g.level] ?? null,
  count: n, max: GUILD.max, leaderId: g.leader_id, createdAt: g.created_at,
});
const short = (g, n) => ({ id: g.id, name: g.name, emblem: g.emblem, level: g.level, count: n, max: GUILD.max, entry: g.entry, minTrophies: g.min_trophies });

// состав: игрок запроса — из памяти (его запись ещё не сохранена), остальные — из базы
function membersOf(db, u, gid, now) {
  return db.prepare('SELECT * FROM guild_members WHERE guild_id = ?').all(gid)
    .map((x) => { const p = x.user_id === u.id ? u : loadUser(db, x.user_id); return p ? memberRow(p, x, now) : null; }).filter(Boolean)
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || b.wxp - a.wxp || b.xp - a.xp || a.joinedAt - b.joinedAt);
}

// Почему этому игроку сейчас не вступить (null — можно). Тот же ответ — и на карточке гильдии, и при вступлении.
// invited — вступление по приглашению письмом (22.11.2026): глава или заместитель позвал сам, поэтому как вступают
// (открытая, по заявке, закрытая) и порог трофеев не смотрим; пауза, запрет на возврат, уровень и места — как у всех.
function joinBlock(db, u, g, n, now, invited = false) {
  if (memberOf(db, u.id)) return 'Ты уже в гильдии';
  if (u.level < GUILD.joinLevel) return `В гильдию можно с ${GUILD.joinLevel}-го уровня`;
  const w = waitUntil(u), back = backUntil(db, u, g, now);
  // идут и пауза, и запрет на возврат — называем то, что кончится позже
  if (back > now && back >= w) {
    const [left, days] = leftOf(back - now);
    return days ? `Гильдия начала битву без тебя — вернуться можно через ${left} дн.` : `Гильдия начала битву без тебя — вернуться можно через ${left} ч.`;
  }
  if (w > now) return `Вступить в гильдию можно через ${Math.ceil((w - now) / 3600e3)} ч.`;
  if (!invited && g.entry === 'closed') return 'Гильдия закрыта: в неё сейчас не вступить';
  if (!invited && u.trophies < g.min_trophies) return `Для вступления нужно ${g.min_trophies} ${plural(g.min_trophies, 'трофей', 'трофея', 'трофеев')}`;
  if (n >= GUILD.max) return 'В гильдии нет мест';
  return null;
}
// Можно ли сейчас вступить в гильдию g по приглашению (null — можно) и само вступление: состав битвы перед ним снимает
// api.js (warTick), заявки игрока снимает addMember. by — ник позвавшего: в журнале и строке чата — «вступил по
// приглашению …» (поле by у события join; старый клиент подпишет просто «вступил»).
export const invitedBlock = (db, u, g, now) => joinBlock(db, u, g, countOf(db, g.id), now, true);
export function joinByInvite(db, u, g, by, now = Date.now()) {
  const why = invitedBlock(db, u, g, now);
  if (why) fail(why);
  addMember(db, g, u, now, by);
  return { joined: g.id };
}

// Строка списка на экране без гильдии (19.11.2026, разбор экрана: «по строке гильдии нельзя выбрать»): к шапке — описание
// (`raw`: текст главы, перевод ответа его не трогает), кто заходит (`on` — в сети, как в чате гильдии: GUILD.chat.onlineMs;
// `act` — заходили за сутки), счёт битв (`wr`), до какого времени игроку закрыт возврат (`back`, backUntil) и его друзья в ней
// (`fr` — до двух ников, `frN` — сколько всего).
const DAY_MS = 86400e3;
function activityOf(db, ids, now) {
  if (!ids.length) return new Map();
  const rows = db.prepare(`SELECT m.guild_id AS g, SUM(p.last_seen >= ?) AS onN, SUM(p.last_seen >= ?) AS dayN FROM guild_members m
    JOIN users p ON p.id = m.user_id WHERE m.guild_id IN (${ids.map(() => '?').join(',')}) GROUP BY m.guild_id`).all(now - (GUILD.chat?.onlineMs || 120e3), now - DAY_MS, ...ids);
  return new Map(rows.map((r) => [r.g, r]));
}
// друзья игрока, которые состоят в гильдиях (дружба хранится в обе стороны: a — игрок): свежие — первыми
const friendsInGuilds = (db, u) => db.prepare(`SELECT p.id, p.nick, m.guild_id AS gid FROM friends f JOIN users p ON p.id = f.b
  JOIN guild_members m ON m.user_id = f.b WHERE f.a = ? ORDER BY p.last_seen DESC LIMIT 100`).all(u.id);
// счёт битв — как warRecord в guild-war.js (оттуда сюда не импортировать: guild-war.js сам берёт из этого файла)
function wrOf(g) {
  const d = dataOf(g);
  if (d.wr) return { w: d.wr.w || 0, l: d.wr.l || 0, d: d.wr.d || 0 };
  const r = { w: 0, l: 0, d: 0 };
  for (const e of d.log || []) if (e.t === 'war' && e.r) r[e.r === 'win' ? 'w' : e.r === 'loss' ? 'l' : 'd'] += 1;
  return r;
}
function lobbyRows(db, u, rows, now) {
  const act = activityOf(db, rows.map((g) => g.id), now);
  const fr = new Map();
  for (const f of friendsInGuilds(db, u)) fr.set(f.gid, [...(fr.get(f.gid) || []), f.nick || `#${f.id}`]);
  return rows.map((g) => {
    const a = act.get(g.id) || {}, names = fr.get(g.id) || [], back = backUntil(db, u, g, now);
    return { ...short(g, g.n), ...(g.about ? { raw: g.about } : {}), on: a.onN || 0, act: a.dayN || 0, wr: wrOf(g),
      ...(back > now ? { back } : {}), ...(names.length ? { fr: names.slice(0, 2), frN: names.length } : {}) };
  });
}

// Поиск по имени (q) или список гильдий, куда можно вступить: сначала те, чей порог игрок проходит, выше уровнем, полнее.
function listRows(db, u, q, now = Date.now()) {
  const text = String(typeof q === 'string' ? q : '').trim().toLowerCase().slice(0, 16);
  const all = 'SELECT g.*, (SELECT COUNT(*) FROM guild_members m WHERE m.guild_id = g.id) AS n FROM guilds g';
  const rows = text
    ? db.prepare(`SELECT * FROM (${all}) WHERE name_key LIKE ? ESCAPE '\\' ORDER BY level DESC, n DESC, id LIMIT 20`).all(`%${text.replace(/[\\%_]/g, '\\$&')}%`)
    : db.prepare(`SELECT * FROM (${all}) WHERE entry != 'closed' AND n < ? ORDER BY (min_trophies <= ?) DESC, level DESC, n DESC, id LIMIT 20`).all(GUILD.max, u.trophies);
  return lobbyRows(db, u, rows, now);
}

// Глава пропал: не заходил GUILD.leaderIdleDays дней — главенство переходит заместителю, который дольше всех в гильдии,
// нет такого — самому давнему участнику; берётся только тот, кто сам заходил за эти дни (игрок запроса — заходит сейчас).
// Никто не заходил — ничего не меняется. Проверяется, когда кто-то из гильдии открывает её страницу.
function passLeader(db, g, askerId, now) {
  const lead = db.prepare('SELECT last_seen FROM users WHERE id = ?').get(g.leader_id);
  if (lead && now - lead.last_seen < IDLE_MS) return false;
  const next = db.prepare(`SELECT m.user_id FROM guild_members m JOIN users p ON p.id = m.user_id
    WHERE m.guild_id = ? AND m.user_id != ? AND (p.last_seen >= ? OR m.user_id = ?)
    ORDER BY CASE m.role WHEN 'deputy' THEN 0 ELSE 1 END, m.joined_at, m.user_id LIMIT 1`).get(g.id, g.leader_id, now - IDLE_MS, askerId);
  if (!next) return false;
  makeLeader(db, g, next.user_id, now, true);
  return true;
}

// Новый глава; прежний становится заместителем, если есть место, иначе участником.
function makeLeader(db, g, newId, now, auto = false) {
  const old = g.leader_id;
  db.prepare("UPDATE guild_members SET role = 'leader' WHERE user_id = ? AND guild_id = ?").run(newId, g.id);
  const role = deputiesOf(db, g.id) < GUILD.deputies ? 'deputy' : 'member';
  db.prepare('UPDATE guild_members SET role = ? WHERE user_id = ? AND guild_id = ?').run(role, old, g.id);
  db.prepare('UPDATE guilds SET leader_id = ? WHERE id = ?').run(newId, g.id);
  g.leader_id = newId;
  const nick = db.prepare('SELECT nick FROM users WHERE id = ?').get(newId)?.nick || '?';
  logEvent(db, g, { t: 'leader', at: now, who: nick, ...(auto ? { auto: 1 } : {}) }, newId);
}

// Игрок больше не в гильдии (вышел, исключён, распущена, сброс): его объявления на доске обмена и предложения обмена,
// державшиеся на общей гильдии, снимаются (guild-trade.js), вызов на бой — тоже, а из чужих боёв 2 на 2 он выходит.
function dropBoards(db, uid, gid, now) {
  dropTrades(db, uid, now);
  const own = db.prepare('SELECT msg_id FROM guild_duels WHERE from_id = ?').get(uid);
  if (own?.msg_id) chatDrop(db, own.msg_id); // его вызов не состоялся — карточка уходит из чата
  db.prepare('DELETE FROM guild_duels WHERE from_id = ?').run(uid);
  for (const d of db.prepare('SELECT id, seats FROM guild_duels WHERE guild_id = ?').all(gid)) {
    let st;
    try { st = JSON.parse(d.seats); } catch { continue; }
    const a = (st.a || []).filter((x) => x !== uid), b = (st.b || []).filter((x) => x !== uid);
    if (a.length !== (st.a || []).length || b.length !== (st.b || []).length) db.prepare('UPDATE guild_duels SET seats = ? WHERE id = ?').run(JSON.stringify({ a, b }), d.id);
  }
}

function removeGuild(db, gid, now = Date.now()) {
  for (const m of db.prepare('SELECT user_id FROM guild_members WHERE guild_id = ?').all(gid)) dropTrades(db, m.user_id, now);
  db.prepare('DELETE FROM guild_duels WHERE guild_id = ?').run(gid);
  db.prepare('DELETE FROM guild_ads WHERE guild_id = ?').run(gid);
  db.prepare('DELETE FROM guild_chat WHERE guild_id = ?').run(gid);
  db.prepare('DELETE FROM guild_requests WHERE guild_id = ?').run(gid);
  db.prepare('DELETE FROM guild_members WHERE guild_id = ?').run(gid);
  db.prepare('DELETE FROM guilds WHERE id = ?').run(gid);
}

// by — вступил по приглашению этого игрока (ник; 22.11.2026)
function addMember(db, g, p, now, by = null) {
  db.prepare("INSERT INTO guild_members (user_id, guild_id, role, joined_at) VALUES (?, ?, 'member', ?)").run(p.id, g.id, now);
  db.prepare('DELETE FROM guild_requests WHERE user_id = ?').run(p.id);
  // больше всего участников за всё время — в летопись (19.11.2026)
  setData(db, g.id, (d) => { const n = countOf(db, g.id); if (!(d.maxN >= n)) d.maxN = n; });
  logEvent(db, g, { t: 'join', at: now, who: p.nick, ...(by ? { by } : {}) }, p.id);
}

// ---------- страницы ----------
// Вкладка «Гильдия»: своя гильдия целиком (guild) или экран без гильдии (lobby): пауза, свои заявки, куда можно вступить.
export function guildView(db, u, now = Date.now()) {
  let m = memberOf(db, u.id);
  if (!m) {
    const w = waitUntil(u);
    const requests = db.prepare('SELECT guild_id, created_at FROM guild_requests WHERE user_id = ? AND created_at > ? ORDER BY created_at DESC').all(u.id, now - REQ_MS)
      .map((r) => { const g = guildRow(db, r.guild_id); return g ? { ...short(g, countOf(db, g.id)), at: r.created_at } : null; }).filter(Boolean);
    // друзья в гильдиях (19.11.2026) — до трёх, свежие первыми: «Мей — «Лунный альянс»» строкой над списком
    const friends = friendsInGuilds(db, u).slice(0, 3).map((f) => { const g = guildRow(db, f.gid); return g ? { id: f.id, nick: f.nick || `#${f.id}`, gid: g.id, gname: g.name, emblem: g.emblem } : null; }).filter(Boolean);
    return { guild: null, lobby: { wait: w > now ? w : null, requests, list: listRows(db, u, '', now), friends } };
  }
  let g = guildRow(db, m.guild_id);
  if (g.leader_id !== u.id && passLeader(db, g, u.id, now)) { g = guildRow(db, g.id); m = memberOf(db, u.id); }
  grantPerks(u, g);
  const members = membersOf(db, u, g.id, now);
  const requests = m.role === 'member' ? [] : db.prepare('SELECT user_id, created_at, note FROM guild_requests WHERE guild_id = ? AND created_at > ? ORDER BY created_at').all(g.id, now - REQ_MS)
    .map((r) => { const p = loadUser(db, r.user_id); return p ? { ...brief(p), at: r.created_at, ...(r.note ? { raw: r.note } : {}) } : null; }).filter(Boolean);
  // «Позвать в игру» (19.11.2026): главе и заместителям — кого и когда уже звали (снова можно через GUILD.callHours)
  if (m.role !== 'member') {
    const calls = dataOf(g).calls || {};
    for (const p of members) if (calls[p.id] && now - calls[p.id] < GUILD.callHours * 3600e3) p.called = calls[p.id];
  }
  return { guild: { ...head(g, members.length), role: m.role, joinedAt: m.joined_at, members, requests, log: (dataOf(g).log || []).slice(-GUILD.logKeep).reverse() }, lobby: null }; // журнал: на странице 5 и «Показать все» (19.11.2026)
}

export function listGuilds(db, u, q, now = Date.now()) {
  return { list: listRows(db, u, q, now) };
}

// Карточка чужой (или своей) гильдии: шапка, состав и можно ли вступить.
export function guildCard(db, u, id, now = Date.now()) {
  const g = guildRow(db, toId(id, 'Гильдия не найдена')) || fail('Гильдия не найдена');
  const members = membersOf(db, u, g.id, now);
  const mine = members.some((p) => p.id === u.id);
  const requested = !mine && !!db.prepare('SELECT 1 FROM guild_requests WHERE guild_id = ? AND user_id = ? AND created_at > ?').get(g.id, u.id, now - REQ_MS);
  // карточка гильдии, 19.11.2026 («давай это окно сделаем лучше и красивее»): счёт битв и кто из состава — друг игрока
  const fr = new Set(db.prepare('SELECT b FROM friends WHERE a = ?').all(u.id).map((r) => r.b));
  for (const p of members) if (fr.has(p.id)) p.friend = true;
  return { card: { ...head(g, members.length), members, mine, requested, wr: wrOf(g), block: mine ? null : joinBlock(db, u, g, members.length, now) } };
}

// Украшения за уровень гильдии (GUILD.frame, GUILD.title): рамка профиля и титул достаются участнику, когда он
// открывает страницу гильдии такого уровня, и остаются у него, даже если он потом выйдет.
function grantPerks(u, g) {
  if (g.level >= GUILD.frame.level && !(u.profile.frames || []).includes(GUILD.frame.id)) u.profile.frames = [...(u.profile.frames || []), GUILD.frame.id];
  if (g.level >= GUILD.title.level) addTitle(u, GUILD.title.id);
}

// Коротко для профиля (me): гильдия игрока и сколько заявок ждёт главу или заместителя; без гильдии — до какого времени пауза.
// duels: false — игроку не открыты дружеские бои гильдии (закрытый тест, ключ guildb): карточки вызовов в чате он не
// видит, и в непрочитанное они не идут.
export function guildBrief(db, u, now = Date.now(), { duels = true } = {}) {
  const m = memberOf(db, u.id);
  if (!m) { const w = waitUntil(u); return { guild: null, guildWait: w > now ? w : null }; }
  const g = guildRow(db, m.guild_id);
  const requests = m.role === 'member' ? 0 : db.prepare('SELECT COUNT(*) AS n FROM guild_requests WHERE guild_id = ? AND created_at > ?').get(g.id, now - REQ_MS).n;
  return { guild: { id: g.id, name: g.name, emblem: g.emblem, role: m.role, level: g.level, requests, unread: unreadOf(db, m, duels), mention: mentionsOf(db, m) }, guildWait: null };
}

// Гильдия игрока для его карточки (профиль, 19.11.2026, хозяин игры: «добавь чтобы в профиле писался клан и можно было его
// просмотреть»): имя, значок, уровень, роль и сколько в ней — без заявок, чата и пауз; не в гильдии — null.
export function guildTag(db, uid) {
  const m = memberOf(db, uid);
  const g = m && guildRow(db, m.guild_id);
  return g ? { id: g.id, name: g.name, emblem: g.emblem, level: g.level, role: m.role, count: countOf(db, g.id), max: GUILD.max } : null;
}

// ---------- действия ----------
export function createGuild(db, u, body, now = Date.now()) {
  if (memberOf(db, u.id)) fail('Ты уже в гильдии');
  if (u.level < GUILD.createLevel) fail(`Создать гильдию можно с ${GUILD.createLevel}-го уровня`);
  const w = waitUntil(u);
  if (w > now) fail(`Создать гильдию можно через ${Math.ceil((w - now) / 3600e3)} ч.`);
  const name = cleanName(db, body.name);
  const emblem = cleanEmblem(body.emblem);
  const about = cleanAbout(body.about);
  const entry = body.entry === undefined ? 'open' : cleanEntry(body.entry);
  const min = body.minTrophies === undefined ? 0 : cleanMin(body.minTrophies);
  if (u.iskry < GUILD.createCost) fail(`Создание гильдии стоит ${GUILD.createCost} ${plural(GUILD.createCost, 'искру', 'искры', 'искр')}`);
  u.iskry -= GUILD.createCost;
  const r = db.prepare(`INSERT INTO guilds (name, name_key, emblem, about, entry, min_trophies, leader_id, xp, level, created_at, data)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`).run(name, name.toLowerCase(), emblem, about, entry, min, u.id, now, JSON.stringify({ log: [{ t: 'create', at: now, who: u.nick }] }));
  const gid = Number(r.lastInsertRowid);
  db.prepare("INSERT INTO guild_members (user_id, guild_id, role, joined_at) VALUES (?, ?, 'leader', ?)").run(u.id, gid, now);
  db.prepare('DELETE FROM guild_requests WHERE user_id = ?').run(u.id);
  return { created: gid };
}

// Вступить: открытая — сразу, по заявке — заявка главе и заместителям.
// note — пара слов главе в заявке (19.11.2026, «Состав», вторая пачка): необязательно, до GUILD.reqNoteMax символов,
// чистится, как сообщение чата (плохие слова — звёздочками); у открытой гильдии не нужно — вступают сразу
function cleanNote(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const s = cleanChat(raw);
  if ([...s].length > GUILD.reqNoteMax) fail(`Сообщение главе — не длиннее ${GUILD.reqNoteMax} символов`);
  return s;
}
export function joinGuild(db, u, id, now = Date.now(), noteRaw = '') {
  const g = guildRow(db, toId(id, 'Гильдия не найдена')) || fail('Гильдия не найдена');
  const block = joinBlock(db, u, g, countOf(db, g.id), now);
  if (block) fail(block);
  if (g.entry === 'open') { addMember(db, g, u, now); return { joined: g.id }; }
  db.prepare('DELETE FROM guild_requests WHERE created_at <= ?').run(now - REQ_MS);
  if (db.prepare('SELECT 1 FROM guild_requests WHERE guild_id = ? AND user_id = ?').get(g.id, u.id)) return { requested: g.id };
  if (db.prepare('SELECT COUNT(*) AS n FROM guild_requests WHERE user_id = ?').get(u.id).n >= GUILD.requestsMax) fail(`Заявок одновременно — не больше ${GUILD.requestsMax}`);
  if (db.prepare('SELECT COUNT(*) AS n FROM guild_requests WHERE guild_id = ?').get(g.id).n >= GUILD.inboxMax) fail('У гильдии слишком много заявок — попробуй позже');
  const note = cleanNote(noteRaw);
  db.prepare('INSERT INTO guild_requests (guild_id, user_id, created_at, note) VALUES (?, ?, ?, ?)').run(g.id, u.id, now, note);
  return { requested: g.id, note };
}

export function cancelRequest(db, u, id) {
  db.prepare('DELETE FROM guild_requests WHERE guild_id = ? AND user_id = ?').run(toId(id, 'Гильдия не найдена'), u.id);
  return {};
}

// «Позвать в игру» (19.11.2026, «Состав», вторая пачка): глава или заместитель — участнику, которого сейчас нет в игре; бот
// пишет ему в личку (вид gcall — шлёт api.js, только с ботом). Одного участника — не чаще раза в GUILD.callHours часов
// (guilds.data.calls: кого и когда звали; старые записи убираются тут же)
export function callMember(db, u, userId, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id <= 0) fail('Игрок не найден');
  if (id === u.id) fail('Себя не позвать');
  const t = memberOf(db, id);
  if (!t || t.guild_id !== g.id) fail('Этот игрок не в твоей гильдии');
  const p = loadUser(db, id) || fail('Игрок не найден');
  if (now - (p.lastSeen || 0) < GUILD.chat.onlineMs) fail('Игрок и так в игре');
  const was = (dataOf(g).calls || {})[id] || 0, gap = GUILD.callHours * 3600e3;
  if (now - was < gap) fail(`Уже звали — снова можно через ${Math.ceil((was + gap - now) / 3600e3)} ч`);
  setData(db, g.id, (d) => {
    const c = d.calls || {};
    for (const k of Object.keys(c)) if (now - c[k] >= gap) delete c[k];
    c[id] = now;
    d.calls = c;
  });
  return { called: { id, nick: p.nick, at: now, guild: g.name } };
}

// Ответ на заявку. Игрок за это время ушёл в другую гильдию или пропал — заявка снимается, в ответе note (не ошибка:
// иначе транзакция откатилась бы и заявка осталась висеть).
export function acceptRequest(db, u, userId, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  const uid = toId(userId, 'Игрок не найден');
  const drop = () => db.prepare('DELETE FROM guild_requests WHERE guild_id = ? AND user_id = ?').run(g.id, uid);
  if (!db.prepare('SELECT 1 FROM guild_requests WHERE guild_id = ? AND user_id = ? AND created_at > ?').get(g.id, uid, now - REQ_MS)) { drop(); return { note: 'Заявки уже нет' }; }
  const p = loadUser(db, uid);
  if (!p) { drop(); return { note: 'Игрок не найден' }; }
  if (memberOf(db, uid)) { drop(); return { note: 'Игрок уже в другой гильдии' }; }
  if (waitUntil(p) > now) fail('Игрок недавно вышел из гильдии — пока вступить не может');
  const back = backUntil(db, p, g, now);
  if (back > now) {
    const [left, days] = leftOf(back - now);
    fail(days ? `Гильдия начала битву без этого игрока — принять его можно через ${left} дн.` : `Гильдия начала битву без этого игрока — принять его можно через ${left} ч.`);
  }
  if (countOf(db, g.id) >= GUILD.max) fail('В гильдии нет мест');
  addMember(db, g, p, now);
  return { accepted: uid };
}

export function declineRequest(db, u, userId) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  db.prepare('DELETE FROM guild_requests WHERE guild_id = ? AND user_id = ?').run(g.id, toId(userId, 'Игрок не найден'));
  return {};
}

// Выйти. Глава выходит, только передав главенство; один в гильдии — распускает её (disbandGuild).
export function leaveGuild(db, u, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  if (m.role === 'leader') fail(countOf(db, g.id) > 1 ? 'Сначала передай главенство — или распусти гильдию' : 'Ты один в гильдии — её можно только распустить');
  db.prepare('DELETE FROM guild_members WHERE user_id = ?').run(u.id);
  dropBoards(db, u.id, g.id, now);
  u.guildLeftAt = now;
  noteOut(u, g.id, now);
  logEvent(db, g, { t: 'leave', at: now, who: u.nick }, u.id);
  return { left: g.id };
}

// Исключить: глава — любого, заместитель — только участника.
export function kickMember(db, u, userId, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  const uid = toId(userId, 'Игрок не найден');
  if (uid === u.id) fail('Себя исключить нельзя');
  const t = memberOf(db, uid);
  if (!t || t.guild_id !== g.id) fail('Этого игрока нет в гильдии');
  if (t.role === 'leader' || (t.role === 'deputy' && m.role !== 'leader')) fail('На это нет прав');
  db.prepare('DELETE FROM guild_members WHERE user_id = ?').run(uid);
  dropBoards(db, uid, g.id, now);
  const p = loadUser(db, uid);
  if (p) { p.guildLeftAt = now; noteOut(p, g.id, now); saveUser(db, p); }
  logEvent(db, g, { t: 'kick', at: now, who: p?.nick || '?', by: u.nick }, uid);
  return { kicked: uid };
}

// Назначить заместителем или снять — только глава.
export function setRole(db, u, userId, role, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needLeader(m);
  if (role !== 'deputy' && role !== 'member') fail('Нет такой роли');
  const uid = toId(userId, 'Игрок не найден');
  const t = memberOf(db, uid);
  if (!t || t.guild_id !== g.id || uid === u.id) fail('Этого игрока нет в гильдии');
  if (t.role === role) return {};
  if (role === 'deputy' && deputiesOf(db, g.id) >= GUILD.deputies) fail(`Заместителей — не больше ${GUILD.deputies}`);
  db.prepare('UPDATE guild_members SET role = ? WHERE user_id = ?').run(role, uid);
  const nick = db.prepare('SELECT nick FROM users WHERE id = ?').get(uid)?.nick || '?';
  logEvent(db, g, { t: role === 'deputy' ? 'up' : 'down', at: now, who: nick }, uid);
  return { role, user: uid };
}

export function transferLeader(db, u, userId, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needLeader(m);
  const uid = toId(userId, 'Игрок не найден');
  const t = memberOf(db, uid);
  if (!t || t.guild_id !== g.id || uid === u.id) fail('Этого игрока нет в гильдии');
  makeLeader(db, g, uid, now);
  return { leader: uid };
}

// Настройки: описание, вход и порог — глава и заместители; имя (за искры) и значок — только глава.
export function editGuild(db, u, body, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  const set = {};
  if (body.about !== undefined) set.about = cleanAbout(body.about);
  if (body.entry !== undefined) set.entry = cleanEntry(body.entry);
  if (body.minTrophies !== undefined) set.min_trophies = cleanMin(body.minTrophies);
  if (body.emblem !== undefined || body.name !== undefined) needLeader(m);
  if (body.emblem !== undefined) set.emblem = cleanEmblem(body.emblem);
  if (body.name !== undefined) {
    const name = cleanName(db, body.name, g.id);
    if (name !== g.name) {
      if (u.iskry < GUILD.renameCost) fail(`Смена имени гильдии стоит ${GUILD.renameCost} ${plural(GUILD.renameCost, 'искру', 'искры', 'искр')}`);
      u.iskry -= GUILD.renameCost;
      set.name = name;
      set.name_key = name.toLowerCase();
    }
  }
  // имена столбцов — только из этого списка, значения — параметрами
  for (const k of ['about', 'entry', 'min_trophies', 'emblem', 'name', 'name_key']) {
    if (Object.hasOwn(set, k) && set[k] !== g[k]) db.prepare(`UPDATE guilds SET ${k} = ? WHERE id = ?`).run(set[k], g.id);
  }
  if (set.name) logEvent(db, guildRow(db, g.id), { t: 'name', at: now, who: u.nick, v: set.name }, u.id);
  return { edited: g.id };
}

// Распустить — только глава. Паузы на вступление роспуск никому не даёт.
export function disbandGuild(db, u) {
  const { g, m } = myGuild(db, u);
  needLeader(m);
  removeGuild(db, g.id);
  return { disbanded: g.id };
}

// ---------- прокачка ----------
// Очки недели (сундук гильдии, guild-loot.js). У строки гильдии и участника — week и очки за неё (wpts / wxp) и то же
// за прошлую неделю (pweek, pwpts / pwxp). Счётчики переезжают в «прошлую», когда в новой неделе приходят первые
// очки; если очков ещё не было, прошлая неделя так и лежит в week — читать через эти две функции.
export const weekNow = (row, wk, f) => (row.week === wk ? row[f] : 0);
export const weekLast = (row, wk, pk, f, pf) => (row.week === pk ? row[f] : row.week === wk && row.pweek === pk ? row[pf] : 0);

// Опыт гильдии и вклад участника (uid; null — без участника: победа в битве гильдий, выдача из админки). Те же очки
// идут в счёт недели — и гильдии, и участника. Новый уровень — запись в журнал.
export function addGuildXp(db, gid, uid, pts, now = Date.now()) {
  const g = guildRow(db, gid);
  if (!g || !(pts >= 1)) return 0;
  const xp = g.xp + pts, level = guildLevel(xp);
  const wk = weekKey(now), pk = prevWeekKey(now), same = g.week === wk;
  // неделя сменилась — её очки в летопись, если это лучшая неделя гильдии (19.11.2026, guild-week.js chronicle)
  if (!same && g.week && g.wpts > 0) setData(db, gid, (d) => { if (!d.best || g.wpts > d.best.pts) d.best = { pts: g.wpts, week: g.week }; });
  db.prepare('UPDATE guilds SET xp = ?, level = ?, week = ?, wpts = ?, pweek = ?, pwpts = ? WHERE id = ?')
    .run(xp, level, wk, (same ? g.wpts : 0) + pts, same ? g.pweek : pk, same ? g.pwpts : g.week === pk ? g.wpts : 0, gid);
  if (uid) {
    // справа — прежние значения строки: сначала прошлая неделя запоминает то, что было в week / wxp
    db.prepare(`UPDATE guild_members SET xp = xp + ?,
        pwxp = CASE WHEN week = ? THEN pwxp WHEN week = ? THEN wxp ELSE 0 END,
        pweek = CASE WHEN week = ? THEN pweek ELSE ? END,
        wxp = CASE WHEN week = ? THEN wxp + ? ELSE ? END, week = ?
      WHERE user_id = ? AND guild_id = ?`).run(pts, wk, pk, wk, pk, wk, pts, pts, wk, uid, gid);
  }
  if (level > g.level) logEvent(db, g, { t: 'level', at: now, v: level });
  return pts;
}

// Уровни гильдий по их опыту — при запуске сервера (index.js). Пороги GUILD.levels могут поменяться (16.11.2026:
// 2-й уровень — 300 опыта вместо 500), а уровень в строке гильдии пересчитывается только вместе с новым опытом:
// гильдия, которая уже набрала на уровень по новым порогам, ждала бы его до следующей победы. Поднявшейся — запись в
// журнал, как при обычном росте. Возвращает, у скольких гильдий уровень изменился; второй раз подряд — ноль.
export function syncGuildLevels(db, now = Date.now()) {
  let n = 0;
  for (const g of db.prepare('SELECT * FROM guilds').all()) {
    const level = guildLevel(g.xp);
    if (level === g.level) continue;
    db.prepare('UPDATE guilds SET level = ? WHERE id = ?').run(level, g.id);
    if (level > g.level) logEvent(db, g, { t: 'level', at: now, v: level });
    n++;
  }
  return n;
}

// Очки активности: победа на арене и в Испытании (зовёт finishBattle в arena.js); дальше — битвы гильдий. Дружеские бои
// опыта не дают (15.11.2026, хозяин игры). Дневной предел — в u.daily, он сбрасывается в полночь по Москве вместе с
// остальным днём; перешёл в другую гильдию — предел общий.
export function guildPoints(db, u, kind, now = Date.now()) {
  const m = memberOf(db, u.id);
  if (!m || !u.daily) return 0;
  const P = GUILD.points, d = u.daily;
  let pts = 0;
  if (kind === 'arenaWin') {
    if ((d.gw || 0) >= P.arenaPerDay) return 0;
    d.gw = (d.gw || 0) + 1;
    pts = P.arenaWin;
  } else if (kind === 'trialWin') {
    if ((d.gt || 0) >= P.trialPerDay) return 0;
    d.gt = (d.gt || 0) + 1;
    pts = P.trialWin;
  } else return 0;
  return addGuildXp(db, m.guild_id, u.id, pts, now);
}

// ---------- чат гильдии ----------
// Сообщения — строки guild_chat, номер (id) растёт по всей игре: клиент помнит номер последнего увиденного и опросом
// (guild/chat { since }) получает только новые. Текст игроков уходит полем raw: перевод ответа его не трогает
// (server/i18n.js RAW_KEYS). Удалённое сообщение пропадает из базы, а его номер гильдия помнит (data.gone) — так оно
// исчезает и у тех, кто сейчас в чате. Писать и читать может только участник гильдии.
// С части «б» (15.11.2026) в ленте ещё стикеры (эмоции из боя) и карточки вызовов на дружеский бой (game/guild-duel.js:
// вызов вешается в чат, карточка показывает, кто встал в бой, а потом — чем он кончился).
const CHAT = GUILD.chat;
// Ответ на сообщение (28.11.2026, хозяин игры: «сделай так чтоб в основном боте в гильдии можно было отвечать на определенное
// сообщение пользователя как в общем чате»): у строки reply_to — номер исходного (db.js). Исходное подтягивается тут же
// (o — только из своей гильдии): в ленте у ответа re — цитата (replyView).
const CHAT_SQL = `SELECT c.id, c.at, c.user_id, c.text, c.kind, c.data, p.nick, c.reply_to AS rid, o.user_id AS ruid, o.text AS rtext, o.kind AS rkind, op.nick AS rnick
  FROM guild_chat c JOIN users p ON p.id = c.user_id LEFT JOIN guild_chat o ON o.id = c.reply_to AND o.guild_id = c.guild_id LEFT JOIN users op ON op.id = o.user_id
  WHERE c.guild_id = ?`;
const parseData = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
// Сообщение для клиента. Текст — { id, at, uid, nick, raw } (at у текста с упоминаниями — кого упомянули, ids);
// стикер — ещё st (id стикера), raw пуст; карточка вызова — duel: что в вызове записано в data (режим боя и кто стоит,
// итоги по сторонам — подробнее в chatCards в guild-duel.js); просьба об осколках — req (guild-req.js); событие
// гильдии строкой — ev (запись журнала); хвастовство — brag ({ w: 'mythic' | 'transform', ids, open }). Без duels —
// карточки вызовов и просьб не отдаются (закрытый тест следующей части).
// Цитата в ответе: { id, uid, nick, raw } — автор и начало исходного текста (RE_MAX знаков: клиент показывает одну
// строку); исходное — стикер: вместо текста st (id стикера); исходного уже нет (стёрто через сутки, вытеснено новыми,
// удалено автором или главой) — { id, gone: true }, клиент пишет «Сообщение удалено».
const RE_MAX = 90;
function replyView(r) {
  if (r.ruid === null || r.ruid === undefined || (r.rkind && r.rkind !== 'st')) return { id: r.rid, gone: true };
  if (r.rkind === 'st') return { id: r.rid, uid: r.ruid, nick: r.rnick ?? '?', raw: '', st: r.rtext };
  const s = [...r.rtext];
  return { id: r.rid, uid: r.ruid, nick: r.rnick ?? '?', raw: s.length > RE_MAX ? `${s.slice(0, RE_MAX).join('')}…` : r.rtext };
}
const msgView = (r) => {
  const v = { id: r.id, at: r.at, uid: r.user_id, nick: r.nick, raw: r.kind ? '' : r.text };
  if (r.rid !== null && r.rid !== undefined && (!r.kind || r.kind === 'st')) v.re = replyView(r);
  if (r.kind === 'st') v.st = r.text;
  else if (r.kind === 'duel') v.duel = parseData(r.data);
  else if (r.kind === 'req') v.req = parseData(r.data);
  else if (r.kind === 'ev') v.ev = parseData(r.data);
  else if (r.kind === 'brag') v.brag = parseData(r.data);
  else if (!r.kind && r.data) { const d = parseData(r.data); if (Array.isArray(d.at) && d.at.length) v.men = d.at; }
  return v;
};
const noDuel = (duels, alias = 'c.') => (duels ? '' : ` AND ${alias}kind NOT IN ('duel', 'req')`);
// номер сообщения из запроса: целое ≥ 1, иначе 0 («нет»)
const toSeq = (x) => { const n = typeof x === 'number' ? x : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 0; };
// Сообщения хранятся CHAT.keepHours часов (17.11.2026, хозяин игры: «чтобы чат стирал все переписки… оставлял только
// свежие… за последние 24 часа… чтобы не забивать чат, чтобы не нагружался»). Фоновых таймеров нет: старые удаляются,
// когда гильдия читает ленту или пишет в неё (chatPurge), а у всех гильдий разом — при запуске сервера (chatPurgeAll,
// index.js). Непрочитанное считается только по свежим: в гильдии, где ленту давно не открывали, старые ещё лежат.
// Удалённые так сообщения в gone не попадают: они в начале ленты, клиент без них соберёт её при следующем входе в чат.
const keepFrom = (now) => now - CHAT.keepHours * 3600e3;
const chatPurge = (db, gid, now) => db.prepare('DELETE FROM guild_chat WHERE guild_id = ? AND at < ?').run(gid, keepFrom(now)).changes;
export const chatPurgeAll = (db, now = Date.now()) => db.prepare('DELETE FROM guild_chat WHERE at < ?').run(keepFrom(now)).changes;
// непрочитанные сообщения участника m: чужие, свежие (не старше CHAT.keepHours), новее последнего увиденного (считаем
// не дальше сотни)
function unreadOf(db, m, duels = true) {
  return db.prepare(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM guild_chat WHERE guild_id = ? AND id > ? AND user_id != ? AND at >= ? AND kind != 'ev'${noDuel(duels, '')} LIMIT 100)`)
    .get(m.guild_id, m.chat_seen || 0, m.user_id, keepFrom(Date.now())).n;
}
// Непрочитанные сообщения, где участника упомянули (@ник, 19.11.2026): метка «@» на вкладке «Чат» и в меню.
function mentionsOf(db, m) {
  return db.prepare(`SELECT COUNT(*) AS n FROM guild_chat c WHERE c.guild_id = ? AND c.id > ? AND c.user_id != ? AND c.at >= ? AND c.kind = ''
    AND c.data IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(c.data, '$.at') WHERE value = ?)`).get(m.guild_id, m.chat_seen || 0, m.user_id, keepFrom(Date.now()), m.user_id).n;
}
// То же для фонового опроса (duel/inbox в api.js): метка на вкладке «Гильдия» появляется сама, без действий игрока.
// Не в гильдии — null.
export function chatUnread(db, u, { duels = true } = {}) {
  const m = memberOf(db, u.id);
  return m ? unreadOf(db, m, duels) : null;
}
export function chatMentions(db, u) {
  const m = memberOf(db, u.id);
  return m ? mentionsOf(db, m) : 0;
}

// Лента чата. Без параметров — последняя страница; since — всё новее этого номера (накопилось больше страницы —
// последняя страница и reset: клиент заменит ленту); before — страница старше этого номера (история, «увиденное» не
// трогает). more — есть ли сообщения ещё старше; gone — номера недавно удалённых; last — номер самого нового в гильдии;
// seen — до какого номера игрок читал раньше (клиент ставит перед следующим черту «новые сообщения»).
export function chatView(db, u, body = {}, { duels = true } = {}) {
  const { g, m } = myGuild(db, u);
  chatPurge(db, g.id, Date.now());
  const since = toSeq(body.since), before = toSeq(body.before);
  const out = { msgs: [], gone: dataOf(g).gone || [], seen: m.chat_seen || 0 };
  const only = noDuel(duels);
  if (before) {
    const rows = db.prepare(`${CHAT_SQL}${only} AND c.id < ? ORDER BY c.id DESC LIMIT ?`).all(g.id, before, CHAT.page + 1);
    out.more = rows.length > CHAT.page;
    out.msgs = rows.slice(0, CHAT.page).reverse().map(msgView);
    out.older = true;
  } else {
    const rows = db.prepare(`${CHAT_SQL}${only} AND c.id > ? ORDER BY c.id DESC LIMIT ?`).all(g.id, since, CHAT.page + 1);
    const over = rows.length > CHAT.page;
    out.msgs = rows.slice(0, CHAT.page).reverse().map(msgView);
    if (!since || over) { // первая загрузка или накопилось больше страницы — лента целиком
      out.reset = true;
      out.more = over || (out.msgs.length > 0 && !!db.prepare(`SELECT 1 FROM guild_chat WHERE guild_id = ? AND id < ?${noDuel(duels, '')} LIMIT 1`).get(g.id, out.msgs[0].id));
    }
  }
  out.last = db.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM guild_chat WHERE guild_id = ?').get(g.id).n;
  if (!before && out.last > (m.chat_seen || 0)) db.prepare('UPDATE guild_members SET chat_seen = ? WHERE user_id = ?').run(out.last, u.id);
  // 19.11.2026: on — кто из гильдии сейчас в игре (кроме самого игрока; GUILD.chat.onlineMs), pin — объявление главы
  // над лентой (chatPin), mute — до какого времени игрок заглушён (muteMember)
  const t = Date.now();
  out.on = db.prepare('SELECT m.user_id AS id FROM guild_members m JOIN users p ON p.id = m.user_id WHERE m.guild_id = ? AND m.user_id != ? AND p.last_seen >= ?')
    .all(g.id, u.id, t - CHAT.onlineMs).map((r) => r.id);
  out.pin = (CHAT.pin && dataOf(g).pin) || null;
  if (m.muted_until > t) out.mute = m.muted_until;
  return out;
}

// Заглушён ли участник (строка guild_members): пишет в чат, вешает вызов, просит осколки — отказ с тем, сколько ждать
export function muteCheck(m, now = Date.now()) {
  const left = (m?.muted_until || 0) - now;
  if (left <= 0) return;
  const min = Math.ceil(left / 60e3);
  fail(min < 60 ? `Тебя заглушили в чате гильдии — ещё ${min} мин.` : `Тебя заглушили в чате гильдии — ещё ${Math.ceil(min / 60)} ч.`);
}
// Упоминания в тексте (@ник, 19.11.2026): кого из участников гильдии (кроме автора) назвали — не больше CHAT.mention.
// Ник может быть с пробелами — ищем каждый ник гильдии целиком, длинные первыми (чтобы «@Аня Ли» не стало «@Аня»).
function mentionsIn(db, gid, uid, text) {
  if (!text.includes('@')) return [];
  const low = text.toLowerCase(), ids = [];
  const nicks = db.prepare('SELECT m.user_id AS id, p.nick FROM guild_members m JOIN users p ON p.id = m.user_id WHERE m.guild_id = ? AND m.user_id != ?').all(gid, uid)
    .filter((r) => r.nick).sort((a, b) => b.nick.length - a.nick.length);
  let low2 = low;
  for (const r of nicks) {
    const tag = `@${r.nick.toLowerCase()}`;
    let hit = false;
    for (let at = low2.indexOf(tag); at >= 0; at = low2.indexOf(tag, at + 1)) {
      const next = low2[at + tag.length];
      if (next && /[\p{L}\p{N}_]/u.test(next)) continue; // «@Аня» внутри «@Анютка» — не она
      hit = true;
      // найденный ник затираем: «@Мей Ли» не должно упомянуть ещё и «Мей» (длинные ники идут первыми)
      low2 = low2.slice(0, at) + ' '.repeat(tag.length) + low2.slice(at + tag.length);
    }
    if (!hit) continue;
    ids.push(r.id);
    if (ids.length >= CHAT.mention) break;
  }
  return ids;
}

// Частота сообщений: не чаще раза в gapMs и не больше perMin в минуту (u.chat: at — последнее, w — начало минуты,
// n — в ней). Вызов на бой — тоже сообщение в чате (guild-duel.js postDuel): та же частота.
export function chatRate(u, now = Date.now()) {
  const c = u.chat || (u.chat = { at: 0, w: 0, n: 0 });
  if (now - c.at < CHAT.gapMs) fail('Не так быстро: одно сообщение в секунду');
  if (now - c.w >= 60e3) { c.w = now; c.n = 0; }
  if (c.n >= CHAT.perMin) fail('Слишком много сообщений. Подожди минуту');
  c.at = now;
  c.n += 1;
}
// Номер изменения карточки — из общего счётчика (meta chat_upd), а не время: два изменения в одну миллисекунду и
// удалённая карточка с самым большим номером не сбивают клиенту «что изменилось после такого-то».
function nextUpd(db) {
  const n = (Number(getMeta(db, 'chat_upd')) || 0) + 1;
  setMeta(db, 'chat_upd', String(n));
  return n;
}
// Новая строка ленты: текст, стикер (kind 'st') или карточка вызова (kind 'duel', data). В базе — только последние
// CHAT.keep сообщений гильдии и не старше CHAT.keepHours часов. Возвращает номер сообщения.
// re — номер сообщения, на которое это ответ (текст и стикер; проверяет replyTarget).
export function chatPost(db, gid, uid, { kind = '', text = '', data = null, re = 0 } = {}, now = Date.now()) {
  const card = kind === 'duel' || kind === 'req'; // у карточек — номер изменения (клиент забирает изменённые по нему)
  const id = Number(db.prepare('INSERT INTO guild_chat (guild_id, user_id, at, text, kind, data, upd, reply_to) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(gid, uid, now, text, kind, data ? JSON.stringify(data) : null, card ? nextUpd(db) : 0, re || null).lastInsertRowid);
  db.prepare(`DELETE FROM guild_chat WHERE guild_id = ? AND id <= COALESCE(
    (SELECT id FROM guild_chat WHERE guild_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?), 0)`).run(gid, gid, CHAT.keep);
  chatPurge(db, gid, now);
  return id;
}
// Карточка вызова поменялась (выбирают карты, бой начался, закончился): новые поля — в data, номер изменения — дальше.
// Вызов истёк или снят — карточку не меняют, а убирают (chatDrop). Карточки нет (её вытеснили новые сообщения или удалили) — ничего.
export function chatCard(db, msgId, patch) {
  const r = db.prepare("SELECT data FROM guild_chat WHERE id = ? AND kind IN ('duel', 'req')").get(msgId);
  if (!r) return false;
  db.prepare('UPDATE guild_chat SET data = ?, upd = ? WHERE id = ?').run(JSON.stringify({ ...parseData(r.data), ...patch }), nextUpd(db), msgId);
  return true;
}

// Номер удалённого сообщения — в data.gone гильдии (последние CHAT.goneKeep): опрос отдаёт их, и сообщение пропадает и
// у тех, кто сейчас в чате. Данные гильдии читаются здесь же — у вызывающего строка могла устареть.
function goneAdd(db, gid, mid) {
  setData(db, gid, (d) => { d.gone = [...(d.gone || []), mid].slice(-CHAT.goneKeep); if (d.pin?.id === mid) delete d.pin; });
}
// Карточка вызова, который так и не стал боем (истёк, снят, заменён новым, отменён посреди выбора карт), из ленты
// убирается совсем (19.11.2026, хозяин игры: «сообщение о том что вызов снят чтоб пропадало и оставалось только после
// проведенного боя с небольшой статой»; до этого она оставалась строкой «Вызов снят» / «Вызов истёк»). Карточки нет — ничего.
export function chatDrop(db, msgId) {
  const r = db.prepare("SELECT guild_id FROM guild_chat WHERE id = ? AND kind = 'duel'").get(msgId);
  if (!r) return false;
  db.prepare('DELETE FROM guild_chat WHERE id = ?').run(msgId);
  goneAdd(db, r.guild_id, msgId);
  return true;
}

// На что ответ (re в запросе): нет поля, null или 0 — обычное сообщение; иначе — номер текста или стикера своей гильдии,
// который ещё в ленте. Стёрли, номер чужой или это карточка (вызов, просьба, хвастовство, событие) — отказ, а не
// сообщение без цитаты: игрок видел, на что отвечает.
function replyTarget(db, gid, re, now) {
  if (re === undefined || re === null || re === 0) return 0;
  const id = CHAT.reply ? toSeq(re) : 0;
  if (!id || !db.prepare("SELECT 1 FROM guild_chat WHERE id = ? AND guild_id = ? AND kind IN ('', 'st') AND at >= ?").get(id, gid, keepFrom(now))) fail('Сообщение, на которое ты отвечаешь, уже удалено');
  return id;
}
// Написать в чат: текст ({ text }) или стикер ({ sticker: id эмоции из EMOTES.ids }); с re — ответ на сообщение (и
// текстом, и стикером). В ответе — лента с номера since (как опрос): своё сообщение и всё, что пришло, пока игрок печатал.
export function chatSay(db, u, body = {}, now = Date.now(), opts = {}) {
  const { g, m } = myGuild(db, u);
  muteCheck(m, now);
  let post;
  if (body.sticker !== undefined) {
    const st = body.sticker;
    if (!CHAT.stickers || typeof st !== 'string' || !emoteOk(u, st)) fail('Нет такого стикера'); // из набора акции — только у владельца
    post = { kind: 'st', text: st };
  } else {
    const text = cleanChat(body.text), at = mentionsIn(db, g.id, u.id, text);
    post = { text, ...(at.length ? { data: { at } } : {}) };
  }
  post.re = replyTarget(db, g.id, body.re, now); // до частоты: отказ по цитате не тратит «сообщение в секунду»
  chatRate(u, now);
  chatPost(db, g.id, u.id, post, now);
  return chatView(db, u, { since: toSeq(body.since) }, opts);
}

// Удалить сообщение: своё — любой участник, чужое — глава и заместители. Уже удалено — не ошибка.
export function chatUnsay(db, u, id) {
  const { g, m } = myGuild(db, u);
  const mid = toSeq(id) || fail('Сообщения уже нет');
  const row = db.prepare('SELECT user_id, kind FROM guild_chat WHERE id = ? AND guild_id = ?').get(mid, g.id);
  if (!row) return { gone: mid };
  if (row.user_id !== u.id && m.role === 'member') fail('Чужое сообщение удаляют только глава и заместители');
  // открытый вызов из чата не удаляется — его снимают кнопкой на карточке (иначе вызов висел бы без карточки)
  if (row.kind === 'duel' && db.prepare('SELECT 1 FROM guild_duels WHERE msg_id = ?').get(mid)) fail('Вызов ещё открыт — сними его кнопкой «Снять»');
  db.prepare('DELETE FROM guild_chat WHERE id = ?').run(mid);
  goneAdd(db, g.id, mid);
  return { gone: mid };
}

// ---------- объявление, заглушка, хвастовство, события (19.11.2026, разбор чата) ----------
// Объявление (п. 9): глава и заместители закрепляют одно текстовое сообщение над лентой. Хранится копия (raw, автор,
// время) в данных гильдии — сообщение в ленте через сутки удалится, а объявление висит, пока его не снимут или не
// заменят. Удалили само сообщение — снимается и объявление (goneAdd).
export function chatPin(db, u, id, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  if (!CHAT.pin) fail('Закреп пока недоступен');
  const mid = toSeq(id) || fail('Сообщения уже нет');
  const r = db.prepare(`${CHAT_SQL} AND c.id = ?`).get(g.id, mid) || fail('Сообщения уже нет');
  if (r.kind) fail('Закрепить можно только текст');
  const pin = { id: r.id, uid: r.user_id, nick: r.nick, raw: r.text, at: r.at, by: u.nick, pinAt: now };
  setData(db, g.id, (d) => { d.pin = pin; });
  return { pin };
}
export function chatUnpin(db, u) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  setData(db, g.id, (d) => { delete d.pin; });
  return { pin: null };
}
// Заглушить участника (п. 13): глава — любого, заместитель — только участника (как с исключением); hours — из
// CHAT.muteHours, 0 — снять. Заглушённый не пишет в чат, не вешает вызовы и не просит осколки; читать может. В журнал и
// строкой в ленту — кто и на сколько (чтобы было видно всем).
export function muteMember(db, u, userId, hours, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  needOfficer(m);
  const uid = toId(userId, 'Игрок не найден');
  if (uid === u.id) fail('Себя заглушить нельзя');
  const t = memberOf(db, uid);
  if (!t || t.guild_id !== g.id) fail('Этого игрока нет в гильдии');
  if (t.role === 'leader' || (t.role === 'deputy' && m.role !== 'leader')) fail('На это нет прав');
  const h = Number(hours);
  if (h !== 0 && !CHAT.muteHours.includes(h)) fail('Нет такого срока');
  db.prepare('UPDATE guild_members SET muted_until = ? WHERE user_id = ?').run(h ? now + h * 3600e3 : 0, uid);
  const nick = db.prepare('SELECT nick FROM users WHERE id = ?').get(uid)?.nick || '?';
  if (h) logEvent(db, g, { t: 'mute', at: now, who: nick, by: u.nick, h }, uid);
  else if (t.muted_until > now) logEvent(db, g, { t: 'unmute', at: now, who: nick, by: u.nick }, uid);
  return { muted: uid, until: h ? now + h * 3600e3 : 0 };
}
// Хвастовство (п. 8): Mythic из крутки или Преображение — карточкой в ленту от имени игрока (api.js после pull и
// card/transform). Не в гильдии — ничего. Частоты сообщений не тратит: это не он пишет.
export function chatBrag(db, u, data, now = Date.now()) {
  if (!CHAT.brag) return 0;
  const m = memberOf(db, u.id);
  return m ? chatPost(db, m.guild_id, u.id, { kind: 'brag', data }, now) : 0;
}
// Строка события в ленте без записи в журнал (напоминание о битве — guild-war.js remindWar)
export function chatEvent(db, gid, uid, data, now = Date.now()) {
  return CHAT.events ? chatPost(db, gid, uid, { kind: 'ev', data }, now) : 0;
}
// Строка «сундук прошлой недели готов» — один раз на неделю гильдии, когда первый участник его открыл (guild-loot.js):
// остальным — напоминание забрать свой. В журнал не идёт.
export function chatChestNote(db, gid, uid, wk, now = Date.now()) {
  if (!CHAT.events) return;
  let fresh = false;
  setData(db, gid, (d) => { if (d.chestNote !== wk) { d.chestNote = wk; fresh = true; } });
  if (fresh) chatPost(db, gid, uid, { kind: 'ev', data: { t: 'chest', at: now } }, now);
}
// Кто есть кто в карточках (просьбы об осколках): ник и ава
export const whoOf = (p) => ({ id: p.id, nick: p.nick, avatar: p.profile.avatar, photo: shownPhoto(p), avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0 });

// Полный сброс игрока (game/reset.js): он уходит из гильдии. Был главой — главенство получает заместитель или самый
// давний участник (тут не важно, когда тот заходил); был один — гильдия удаляется. Его заявки снимаются.
export function dropPlayer(db, uid, now = Date.now()) {
  db.prepare('DELETE FROM guild_requests WHERE user_id = ?').run(uid);
  db.prepare('DELETE FROM guild_chat WHERE user_id = ?').run(uid);
  const m = memberOf(db, uid);
  if (!m) return;
  const g = guildRow(db, m.guild_id);
  if (m.role === 'leader') {
    const next = db.prepare(`SELECT user_id FROM guild_members WHERE guild_id = ? AND user_id != ?
      ORDER BY CASE role WHEN 'deputy' THEN 0 ELSE 1 END, joined_at, user_id LIMIT 1`).get(g.id, uid);
    if (!next) { removeGuild(db, g.id); return; }
    makeLeader(db, g, next.user_id, now, true);
  }
  db.prepare('DELETE FROM guild_members WHERE user_id = ?').run(uid);
  dropBoards(db, uid, g.id, now);
}
