// Приглашение в гильдию письмом (22.11.2026, хозяин игры: «над сделать чтоб можно было приглашать главам и замам гильдий
// по почте игроков разных потому что же щас только через общий чат можно связться а многие его не чекают»).
// Глава или заместитель зовёт игрока (guild/invite { to }) — ему приходит письмо в почту (mail.js sendInviteMail: строка
// mail с kind 'ginv', без награды — «Забрать всё» и счёт наград его не трогают), в письме — гильдия и «Вступить» / «Нет»
// (mail/invite { id, answer }). Приглашение — строка guild_invites (db.js): из какой гильдии, кого, кто позвал, номер
// письма, ответ. Кого позвать — guild/invite/who: друзья без гильдии, свободные игроки (без гильдии, заходили недавно),
// поиск — общий с «Кому подарить» (social.js findPlayers). У каждого — почему сейчас не позвать (why) и приглашение, которое
// ещё ждёт ответа (sent). Числа — GUILD.invite (config.js), они же — в README «Баланс».
// Пауза после выхода из гильдии и запрет на возврат отправке не мешают: письмо живёт GUILD.invite.days дней — их проверит
// вступление (guild.js invitedBlock). Бот пишет приглашённому, которого нет в игре, — вид ginvite (notify.js; шлёт api.js
// после записи в базу, не чаще раза в GUILD.invite.notifyHours часов на все приглашения сразу).
import { GUILD, dayKey } from '../config.js';
import { loadUser } from '../db.js';
import { fail } from './user.js';
import { memberOf, guildRow, countOf, officerGuild, invitedBlock, joinByInvite, leftOf } from './guild.js';
import { brief, findPlayers } from './social.js';
import { sendInviteMail, revokeLetter, markRead, findLetter, letterView } from './mail.js';

const INV = GUILD.invite;
const DAY = 86400e3, MSK = 3 * 3600e3;
const SAME_MS = INV.sameDays * DAY, LIVE_MS = INV.days * DAY;
const GUEST_FROM = 9e11; // гости из браузера (не Telegram) — в списке свободных игроков их нет
const FREE_SCAN = 200; // сколько свободных игроков перебрать, чтобы набрать INV.freeMax подходящих

// Номер игрока или письма из запроса: число или строка из цифр (массив [5] Number() превратил бы в 5); иначе 0
const idOf = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n >= 1 ? n : 0;
};
const dayStart = (now) => Math.floor((now + MSK) / DAY) * DAY - MSK; // полночь по Москве
const isOpen = (inv, now) => !inv.answered_at && now < inv.created_at + LIVE_MS;
// того же игрока снова — через sameDays дней от приглашения, а если он ответил — от ответа
const againAt = (inv) => Math.max(inv.created_at, inv.answered_at || 0) + SAME_MS;
function againText(ms) {
  const [n, days] = leftOf(ms); // фразы — целиком на дни и на часы: словарь перевода держит обе
  return days ? `Уже звали — снова можно через ${n} дн.` : `Уже звали — снова можно через ${n} ч.`;
}

// Всё, что нужно проверкам одной гильдии: сколько в ней людей, сколько приглашений она ещё может отправить сегодня,
// подготовленные запросы (список «Кого позвать» проверяет десятки игроков). canGuild(id) — гильдии игроку открыты
// (закрытый тест, api.js feat).
function ctxOf(db, u, g, now, canGuild) {
  const today = db.prepare('SELECT COUNT(*) AS n FROM guild_invites WHERE guild_id = ? AND created_at >= ?').get(g.id, dayStart(now)).n;
  return {
    db, u, g, canGuild, n: countOf(db, g.id), left: Math.max(0, INV.perDay - today),
    last: db.prepare('SELECT * FROM guild_invites WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1'),
    // приглашения игроку без ответа от других гильдий, которые ещё есть (распущенная гильдия места не занимает)
    hold: db.prepare(`SELECT COUNT(*) AS n FROM guild_invites i WHERE i.user_id = ? AND i.answered_at IS NULL AND i.created_at > ? AND i.guild_id != ?
      AND EXISTS (SELECT 1 FROM guilds g WHERE g.id = i.guild_id AND g.created_at <= i.created_at)`),
  };
}

// Можно ли гильдии c.g позвать игрока p сейчас: { why } — нельзя и почему (одной фразой), { sent } — её приглашение
// ещё ждёт ответа ({ at, until }); бывает и то и другое. Пусто — можно. Те же проверки — у отправки, в списке «Кого
// позвать» и в карточке игрока.
function verdict(c, p, now) {
  if (!p) return { why: 'Игрок не найден' };
  if (p.id === c.u.id) return { why: 'Себя не пригласить' };
  if (!c.canGuild(p.id)) return { why: 'Этого игрока пока нельзя позвать' };
  if (memberOf(c.db, p.id)) return { why: 'Игрок уже в гильдии' };
  if (!(p.level >= GUILD.joinLevel)) return { why: `Гильдии игроку откроются с ${GUILD.joinLevel}-го уровня` };
  const last = c.last.get(c.g.id, p.id);
  const out = last && isOpen(last, now) ? { sent: { at: last.created_at, until: last.created_at + LIVE_MS } } : {};
  if (last && againAt(last) > now) return { ...out, why: againText(againAt(last) - now) };
  if (c.hold.get(p.id, now - LIVE_MS, c.g.id).n >= INV.holdMax) return { ...out, why: 'У игрока много приглашений — подожди, пока он ответит' };
  if (c.n >= GUILD.max) return { ...out, why: 'В гильдии нет мест' };
  if (c.left <= 0) return { ...out, why: `Приглашений на сегодня больше нет: ${INV.perDay} в день` };
  return out;
}

// Позвать игрока: письмо ему в почту и строка guild_invites. Старое приглашение той же гильдии, которое ещё ждёт ответа
// (ему уже больше sameDays дней), заменяется новым: его письмо отзывается — у игрока одно письмо от гильдии.
export function sendInvite(db, u, body, now, canGuild) {
  const { g, m } = officerGuild(db, u);
  const c = ctxOf(db, u, g, now, canGuild);
  const id = idOf(body?.to);
  const p = !id ? null : id === u.id ? u : loadUser(db, id);
  const v = verdict(c, p, now);
  if (v.why) fail(v.why);
  const last = c.last.get(g.id, p.id);
  if (last && isOpen(last, now)) {
    revokeLetter(db, last.mail_id, now);
    db.prepare("UPDATE guild_invites SET answered_at = ?, answer = 'renew' WHERE id = ?").run(now, last.id);
  }
  const mailId = sendInviteMail(db, u, p, g, m.role, INV.days, now);
  db.prepare('INSERT INTO guild_invites (guild_id, user_id, from_id, role, g_name, g_emblem, mail_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(g.id, p.id, u.id, m.role, g.name, g.emblem, mailId, now);
  return { sent: { id: p.id, nick: p.nick, at: now, until: now + LIVE_MS }, left: c.left - 1 };
}

// Свободные игроки для списка «Кого позвать»: без гильдии, заходили за freeDays дней, уровень от joinLevel, гильдии им
// открыты; сначала проходящие порог трофеев гильдии, внутри — кто заходил позже; до freeMax. Кандидаты — из таблицы
// activity (дни, когда игрок заходил; индекс activity_day): записи всех игроков не читаются, уровень (он в JSON игрока)
// смотрится только у кандидатов по порядку, пока не наберётся freeMax. skip — уже показанные (друзья).
function freePlayers(db, c, skip, now) {
  const since = now - INV.freeDays * DAY;
  // план запроса (EXPLAIN QUERY PLAN): номера — по индексу activity_day, игроки — по номеру; с DISTINCT в подзапросе
  // SQLite читал бы activity целиком
  const rows = db.prepare(`SELECT p.id FROM users p WHERE p.id IN (SELECT user_id FROM activity WHERE day >= ?)
    AND p.last_seen >= ? AND p.id < ? AND p.id != ? AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.user_id = p.id)
    ORDER BY (p.trophies >= ?) DESC, p.last_seen DESC, p.id LIMIT ?`).all(dayKey(since), since, GUEST_FROM, c.u.id, c.g.min_trophies, FREE_SCAN);
  const level = db.prepare("SELECT json_extract(data, '$.level') AS lv FROM users WHERE id = ?");
  const out = [];
  for (const { id } of rows) {
    if (out.length >= INV.freeMax) break;
    if (skip.has(id) || !(level.get(id)?.lv >= GUILD.joinLevel) || !c.canGuild(id)) continue;
    const p = loadUser(db, id);
    if (p) out.push(p);
  }
  return out;
}

// Кого позвать (guild/invite/who, лёгкий ответ): без q — друзья без гильдии (friends) и свободные игроки (free), с q —
// поиск (list). Строка — как в «Кому подарить» (social.js brief) плюс why / sent; left — сколько ещё приглашений
// гильдия может отправить сегодня, perDay — сколько всего в день.
export function inviteWho(db, u, body, now, canGuild) {
  const { g } = officerGuild(db, u);
  const c = ctxOf(db, u, g, now, canGuild);
  const row = (p) => ({ ...brief(p), ...verdict(c, p, now) });
  const out = { left: c.left, perDay: INV.perDay };
  const q = typeof body?.q === 'string' ? body.q.trim().slice(0, 40) : '';
  if (q) return { ...out, q, list: findPlayers(db, q).map(row) };
  const friendIds = db.prepare('SELECT f.b AS id FROM friends f WHERE f.a = ? AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.user_id = f.b)')
    .all(u.id).map((r) => r.id);
  const friends = friendIds.map((id) => loadUser(db, id)).filter(Boolean).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
  return { ...out, friends: friends.map(row), free: freePlayers(db, c, new Set(friendIds), now).map(row) };
}

// Для карточки игрока (запрос player): смотрит глава или заместитель, а игрок не в гильдии и это не он сам — можно ли его
// позвать ({ can, why?, sent? }); иначе null (поля в карточке нет).
export function cardInvite(db, u, p, now, canGuild) {
  if (!p || p.id === u.id) return null;
  const m = memberOf(db, u.id);
  if (!m || m.role === 'member' || memberOf(db, p.id)) return null;
  const v = verdict(ctxOf(db, u, guildRow(db, m.guild_id), now, canGuild), p, now);
  return { can: !v.why, ...v };
}

// Приглашение в письме: гильдия (живая — сейчас, распущенная — какой была при приглашении), кто позвал и что с ним:
// open — можно вступить, joined — вступил по нему, no — отказался, gone — гильдии больше нет, closed — сейчас нельзя
// (why: уже в гильдии, нет мест, пауза, запрет на возврат, уровень). Имя и описание гильдии — текст игроков: в поле raw
// (перевод ответа его не трогает, server/i18n.js RAW_KEYS).
function inviteView(db, u, inv, now) {
  const g = guildRow(db, inv.guild_id);
  const alive = !!g && g.created_at <= inv.created_at; // гильдия создана позже — это другая гильдия с тем же номером
  const guild = alive
    ? { id: g.id, emblem: g.emblem, level: g.level, count: countOf(db, g.id), max: GUILD.max, entry: g.entry, minTrophies: g.min_trophies, raw: { name: g.name, about: g.about } }
    : { id: inv.guild_id, emblem: inv.g_emblem, raw: { name: inv.g_name, about: '' } };
  const by = { id: inv.from_id, nick: db.prepare('SELECT nick FROM users WHERE id = ?').get(inv.from_id)?.nick || '', role: inv.role };
  if (inv.answer === 'join') return { guild, by, state: 'joined' };
  if (inv.answer === 'no') return { guild, by, state: 'no' };
  if (!alive || inv.answer) return { guild, by, state: 'gone' }; // renew — письмо отозвано, в почте его уже нет
  const why = invitedBlock(db, u, g, now);
  return why ? { guild, by, state: 'closed', why } : { guild, by, state: 'open' };
}

// Почта игрока (запрос mail): к письмам-приглашениям — поле invite (только тем, кому гильдии открыты — решает api.js)
export function attachInvites(db, u, letters, now) {
  const ids = letters.map((l) => l.id);
  if (!ids.length) return letters;
  const rows = db.prepare(`SELECT * FROM guild_invites WHERE user_id = ? AND mail_id IN (${ids.map(() => '?').join(',')})`).all(u.id, ...ids);
  const byMail = new Map(rows.map((r) => [r.mail_id, r]));
  for (const l of letters) { const inv = byMail.get(l.id); if (inv) l.invite = inviteView(db, u, inv, now); }
  return letters;
}

// Ответ на приглашение (mail/invite { id — номер письма, answer: 'join' | 'no' }): только адресат, только письмо в срок и
// без ответа. join — вступление (guild.js joinByInvite: как вступают и порог трофеев не смотрим, остальное — как у всех;
// состав битвы перед ним снимает api.js — warTick); no — отказ: позвавшему этот игрок sameDays дней показывается с
// «Уже звали». Письмо — прочитано; остальные приглашения игрока остаются (после вступления — closed «Ты уже в гильдии»).
// В ответе — письмо с новым состоянием (letter) и, если вступил, номер гильдии (joined).
export function answerInvite(db, u, body, now) {
  const mid = idOf(body?.id);
  if (!mid) fail('Нет такого письма');
  const letter = findLetter(db, u, mid, now);
  const inv = db.prepare('SELECT * FROM guild_invites WHERE mail_id = ? AND user_id = ?').get(mid, u.id) || fail('Нет такого приглашения');
  if (inv.answered_at) fail('На это приглашение уже ответили');
  const answer = body.answer;
  if (answer !== 'join' && answer !== 'no') fail('Нет такого ответа');
  let joined = 0;
  if (answer === 'join') {
    const g = guildRow(db, inv.guild_id);
    if (!g || g.created_at > inv.created_at) fail('Этой гильдии больше нет');
    const by = db.prepare('SELECT nick FROM users WHERE id = ?').get(inv.from_id)?.nick || letter.from_nick || '';
    joined = joinByInvite(db, u, g, by, now).joined;
  }
  db.prepare('UPDATE guild_invites SET answered_at = ?, answer = ? WHERE id = ?').run(now, answer, inv.id);
  markRead(db, u.id, mid, now);
  const view = letterView({ ...letter, read_at: letter.read_at || now }, u);
  view.invite = inviteView(db, u, { ...inv, answered_at: now, answer }, now);
  return { answer, ...(joined ? { joined } : {}), letter: view };
}
