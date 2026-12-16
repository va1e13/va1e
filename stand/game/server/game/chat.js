import { GUILD } from '../config.js';
import { fail, altArt } from './user.js';
import { BAD } from './progress.js';
import { loadUser, getMeta, setMeta } from '../db.js';
import { shownPhoto } from '../avatars.js';

const CHAT = GUILD.chat;
const BAD_RE = new RegExp(BAD.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'giu');

// Чистка текста сообщения. Переводы строк, табуляция и прочие управляющие знаки — в пробел (сообщение — одна строка);
// невидимые (нулевая ширина, смена направления письма, мягкий перенос, метка порядка байтов) — убираются совсем: ими
// прячут слово от фильтра и ломают строку у читающих. Соединитель U+200D оставлен — на нём держатся составные эмодзи.
// Коды перечислены числами: сами знаки в исходнике не видны.
const CHAT_GAPS = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const CHAT_HIDDEN = new RegExp(`[${String.fromCharCode(0xad, 0x200b, 0x200c, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2066, 0x2067, 0x2068, 0x2069, 0xfeff)}]`, 'g');

// чистка нужна и чату гильдии (guild.js: чат гильдии и карточки вызовов шлют текст через неё)
export function cleanChat(raw) {
  const s = String(typeof raw === 'string' ? raw : '').replace(CHAT_HIDDEN, '').replace(CHAT_GAPS, ' ').replace(/\s+/g, ' ').trim();
  if (!s) fail('Пустое сообщение');
  if ([...s].length > CHAT.max) fail(`Сообщение — не длиннее ${CHAT.max} символов`);
  return CHAT.mask ? s.replace(BAD_RE, (m) => '*'.repeat(m.length)) : s;
}

export function prepareChatMessage(u, raw, now) {
  const text = cleanChat(raw);
  // частота: не чаще раза в gapMs и не больше perMin в минуту (u.chat: at — последнее, w — начало минуты, n — в ней)
  const c = u.chat || (u.chat = { at: 0, w: 0, n: 0 });
  if (now - c.at < CHAT.gapMs) fail('Не так быстро: одно сообщение в секунду');
  if (now - c.w >= 60e3) { c.w = now; c.n = 0; }
  if (c.n >= CHAT.perMin) fail('Слишком много сообщений. Подожди минуту');
  c.at = now;
  c.n += 1;
  return text;
}

// ---------- общий чат (public/world-chat.js): хранятся последние CHAT.keep сообщений каждой комнаты ----------
// Комнаты (20.11.2026, хозяин игры: «сделай тут значок ру флага и сша для анг чата»): русская и английская — флаг в шапке
// чата; клиент шлёт room, без него (старый клиент) — русская. У каждой комнаты своя лента: свои first / count, свои
// последние CHAT.keep, ответ — только на сообщение своей комнаты. Номера сообщений общие, поэтому удалённые (gone) —
// одним списком на все комнаты.
// Ответ на сообщение (20.11.2026, хозяин игры: «сделаем чтоб можно было отвечать на сообщения и в целом сделаем дизайн как
// у обычного телеграм чата»): у сообщения reply_to — номер исходного (db.js). В ленте у ответа re — цитата: { id, uid,
// nick, raw } — автор и начало исходного (RE_MAX знаков: клиент показывает одну строку), а исходного уже нет (стёрто
// вместе со старыми или при сбросе игрока) — { id, gone: true }, клиент пишет «Сообщение удалено». Текст игрока — только
// в полях raw: перевод ответа английскому игроку их не трогает (RAW_KEYS в server/i18n.js).
const RE_MAX = 90;
export const WORLD_ROOMS = ['ru', 'en'];
const roomOf = (room) => (WORLD_ROOMS.includes(room) ? room : 'ru');
// игрок, который пишет впервые, в таблице users появляется только в конце своего запроса (api.js сохраняет его после
// обработчика; внешний ключ world_chat отложен) — поэтому LEFT JOIN, а ник и аву отправителя берёт worldFeed из запроса
const worldRows = `SELECT c.id, c.at, c.user_id AS uid, u.nick, c.text AS raw, c.reply_to AS rid, o.user_id AS ruid, ou.nick AS rnick, o.text AS rraw
  FROM world_chat c LEFT JOIN users u ON u.id = c.user_id LEFT JOIN world_chat o ON o.id = c.reply_to LEFT JOIN users ou ON ou.id = o.user_id`;

function worldMsg(r) {
  const m = { id: r.id, at: r.at, uid: r.uid, nick: r.nick ?? '?', raw: r.raw };
  if (r.rid !== null && r.rid !== undefined) {
    const s = r.rraw === null || r.rraw === undefined ? null : [...r.rraw];
    m.re = s ? { id: r.rid, uid: r.ruid, nick: r.rnick ?? '?', raw: s.length > RE_MAX ? `${s.slice(0, RE_MAX).join('')}…` : r.rraw } : { id: r.rid, gone: true };
  }
  return m;
}

// Авы авторов ленты — как у соперника на арене (avaOf в arena.js): фото из Telegram или карта-аватар. По разу на автора:
// клиент кладёт их к себе (who) и берёт по uid; в опросе — только авторы новых сообщений.
const avaOfUser = (p) => ({ photo: shownPhoto(p), avatar: p.profile?.avatar || null, avatarAlt: altArt(p.cards?.[p.profile?.avatar]) ? 1 : 0 });
function whoOf(db, msgs, self) {
  const out = {};
  for (const id of new Set(msgs.map((m) => m.uid))) {
    const p = id === self?.id ? self : loadUser(db, id);
    if (p) out[id] = avaOfUser(p);
  }
  return out;
}

// Сколько игроков сейчас в игре (заходили за CHAT.onlineMs: игра с открытым окном опрашивает сервер раз в 4 с) — строка
// «N в сети» в шапке чата. Считается не чаще раза в 30 с на базу: таблица игроков без индекса по last_seen.
const onlineSeen = new WeakMap();
function onlineCount(db, now) {
  const c = onlineSeen.get(db);
  if (c && now - c.at < 30e3 && now >= c.at) return c.n;
  const n = db.prepare('SELECT COUNT(*) AS n FROM users WHERE last_seen > ?').get(now - CHAT.onlineMs).n;
  onlineSeen.set(db, { at: now, n });
  return n;
}

export function worldLatest(db, room = 'ru') {
  const r = db.prepare(`${worldRows} WHERE c.room = ? ORDER BY c.id DESC LIMIT 1`).get(roomOf(room));
  return r ? worldMsg(r) : null;
}

// Точка на значке общего чата (13.12.2026): номер последнего сообщения комнаты не от этого игрока, 0 — таких нет. Спрашивает
// опрос duel/inbox раз в 4 с — запрос идёт по индексу world_chat_room с конца ленты до первого чужого сообщения.
export function worldNews(db, u, room = 'ru') {
  return db.prepare('SELECT id FROM world_chat WHERE room = ? AND user_id <> ? ORDER BY id DESC LIMIT 1').get(roomOf(room), u.id)?.id || 0;
}

// self — игрок запроса: его ник и ава — из запроса (см. worldRows); room — комната ('ru' / 'en', иначе русская)
export function worldFeed(db, since, now = Date.now(), self = null, room = 'ru') {
  const after = Number.isSafeInteger(since) && since > 0 ? since : 0;
  room = roomOf(room);
  const msgs = db.prepare(`${worldRows} WHERE c.room = ? AND c.id > ? ORDER BY c.id`).all(room, after).map(worldMsg);
  if (self) {
    for (const m of msgs) {
      if (m.uid === self.id) m.nick = self.nick;
      if (m.re?.uid === self.id) m.re.nick = self.nick;
    }
  }
  const { first, count } = db.prepare('SELECT MIN(id) AS first, COUNT(*) AS count FROM world_chat WHERE room = ?').get(room);
  // в сети — и сам спросивший (игрок, который пишет впервые, в базе ещё не записан; число — раз в 30 с); gone — номера
  // сообщений, которые авторы удалили (последние CHAT.goneKeep): у читающих они гаснут на месте, без перечитывания ленты
  return { room, msgs, first, count, who: whoOf(db, msgs, self), on: Math.max(onlineCount(db, now), self ? 1 : 0), gone: goneList(db) };
}

// Удалённые авторами — список номеров в meta world_gone (как data.gone у чата гильдии). Старые сообщения, которые просто
// вышли за CHAT.keep, сюда не пишутся: их клиент убирает по first.
function goneList(db) {
  try { const v = JSON.parse(getMeta(db, 'world_gone') || '[]'); return Array.isArray(v) ? v.filter(Number.isSafeInteger) : []; } catch { return []; }
}

// Удалить своё сообщение (20.11.2026, хозяин игры выбрал: «в меню своего сообщения — пункт „Удалить“ с подтверждением
// вторым нажатием»). Чужое — отказ; сообщения уже нет — как удалено (повтор после обрыва связи не ошибка). Ответы на
// него остаются и показывают «Сообщение удалено» (re.gone в worldFeed). since — как у worldSay: в ответе и новое в ленте.
export function worldUnsay(db, u, body, now) {
  const id = body.id;
  if (!Number.isSafeInteger(id) || id <= 0) fail('Сообщения уже нет');
  const row = db.prepare('SELECT user_id FROM world_chat WHERE id = ?').get(id);
  if (row) {
    if (row.user_id !== u.id) fail('Удалить можно только своё сообщение');
    db.prepare('DELETE FROM world_chat WHERE id = ?').run(id);
    setMeta(db, 'world_gone', JSON.stringify([...goneList(db).filter((x) => x !== id), id].slice(-(CHAT.goneKeep || 40))));
  }
  return Number.isSafeInteger(body.since) && body.since >= 0 ? { id, ...worldFeed(db, body.since, now, u, body.room) } : { id, gone: goneList(db) };
}

// На что ответ (re): нет поля, null или 0 — обычное сообщение; иначе — номер сообщения этой же комнаты, которое ещё есть
// (стёрли, номер чужой или из другой комнаты — отказ, а не сообщение без цитаты: игрок видел, что отвечает).
function replyTarget(db, re, room) {
  if (re === undefined || re === null || re === 0) return null;
  if (!Number.isSafeInteger(re) || re < 0 || !db.prepare('SELECT 1 FROM world_chat WHERE id = ? AND room = ?').get(re, room)) fail('Сообщение, на которое ты отвечаешь, уже удалено');
  return re;
}

// Отправка. key — метка попытки от клиента: повтор той же попытки (связь оборвалась до ответа) не пишет второе сообщение.
// since — номер последнего сообщения у клиента: тогда в ответе ещё и новое в ленте (как опрос) — своё сообщение у
// отправившего встаёт на место без второго запроса.
export function worldSay(db, u, body, now) {
  const key = body.key;
  if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(key)) fail('Попробуй ещё раз');
  const room = roomOf(body.room);
  let id = db.prepare('SELECT id FROM world_chat WHERE user_id = ? AND client_key = ?').get(u.id, key)?.id;
  if (!id) {
    const re = replyTarget(db, body.re, room); // до частоты: отказ по цитате не тратит сообщение в секунду
    const text = prepareChatMessage(u, body.text, now);
    id = Number(db.prepare('INSERT INTO world_chat (user_id, at, text, client_key, reply_to, room) VALUES (?, ?, ?, ?, ?, ?)').run(u.id, now, text, key, re, room).lastInsertRowid);
    db.prepare('DELETE FROM world_chat WHERE room = ? AND id <= (SELECT id FROM world_chat WHERE room = ? ORDER BY id DESC LIMIT 1 OFFSET ?)').run(room, room, CHAT.keep);
  }
  return Number.isSafeInteger(body.since) && body.since >= 0 ? { id, ...worldFeed(db, body.since, now, u, room) } : { id };
}
