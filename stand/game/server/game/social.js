// Друзья, подарки, лайки, таблицы лидеров, карточка игрока.

import { shownPhoto } from '../avatars.js';
import { FRIENDS, ISLANDS, TRADE, BOSSES, GUILD, ABYSS, bossIndex, dayKey, weekKey } from '../config.js';
import { CARDS, ABYSS_WEEK, abyssWeekKey, abyssWeekStart } from '../cards.js';
import { getMeta, loadUser, saveUser, setMeta, tx } from '../db.js';
import { fail, islandIndex, islandEver, altArt, trialBest, trialBestWins } from './user.js';
import { cardView, titleName } from './progress.js';
import { isSeasonChamp } from './season.js';

export const areFriends = (db, a, b) => !!db.prepare('SELECT 1 FROM friends WHERE a = ? AND b = ?').get(a, b);
export const friendSince = (db, a, b) => db.prepare('SELECT since FROM friends WHERE a = ? AND b = ?').get(a, b)?.since ?? null;
const friendCount = (db, id) => db.prepare('SELECT COUNT(*) AS n FROM friends WHERE a = ?').get(id).n;

export function makeFriends(db, a, b, now) {
  const ins = db.prepare('INSERT OR IGNORE INTO friends (a, b, since) VALUES (?, ?, ?)');
  ins.run(a, b, now);
  ins.run(b, a, now);
  db.prepare('DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(a, b, b, a);
}

function findPlayer(db, query) {
  const q = String(query || '').trim().replace(/^@/, '');
  if (!q) fail('Введи ник или код друга');
  const byId = /^\d{1,15}$/.test(q) ? db.prepare('SELECT id FROM users WHERE id = ?').get(Number(q)) : null;
  const row = byId || db.prepare('SELECT id FROM users WHERE nick = ?').get(q);
  if (!row) fail('Игрок не найден');
  return row.id;
}

export function addFriend(db, u, query, now) {
  const id = findPlayer(db, query);
  if (id === u.id) fail('Это ты');
  if (areFriends(db, u.id, id)) fail('Уже в друзьях');
  if (friendCount(db, u.id) >= FRIENDS.max) fail(`Друзей может быть не больше ${FRIENDS.max}`);
  const other = loadUser(db, id);
  // если он уже звал тебя — сразу дружба
  if (db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(id, u.id)) {
    if (friendCount(db, id) >= FRIENDS.max) fail('У этого игрока уже полный список друзей');
    makeFriends(db, u.id, id, now);
    return { accepted: true, nick: other.nick };
  }
  db.prepare('INSERT OR IGNORE INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)').run(u.id, id, now);
  return { requested: true, nick: other.nick, id };
}

export function acceptFriend(db, u, id, now) {
  if (!db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(id, u.id)) fail('Заявки нет');
  if (friendCount(db, u.id) >= FRIENDS.max) fail(`Друзей может быть не больше ${FRIENDS.max}`);
  if (friendCount(db, id) >= FRIENDS.max) fail('У этого игрока уже полный список друзей');
  makeFriends(db, u.id, id, now);
  return { ok: true };
}

export function declineFriend(db, u, id) {
  db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').run(id, u.id);
  db.prepare('DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?').run(u.id, id); // отмена своей
  return { ok: true };
}

export function removeFriend(db, u, id) {
  db.prepare('DELETE FROM friends WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').run(u.id, id, id, u.id);
  db.prepare('DELETE FROM duel_invites WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)').run(u.id, id, id, u.id);
  return { ok: true };
}

export function sendGift(db, u, id, now) {
  if (!areFriends(db, u.id, id)) fail('Подарки — только друзьям');
  const day = dayKey(now);
  const r = db.prepare('INSERT OR IGNORE INTO gifts (from_id, to_id, day) VALUES (?, ?, ?)').run(u.id, id, day);
  if (!r.changes) fail('Сегодня ему уже подарено');
  u.stats.giftsSent = (u.stats.giftsSent || 0) + 1; // титул «Щедрое сердце» (user.js checkTitles; у прежних игроков счётчик — из базы, api.js)
  return { ok: true };
}

// «Подарить всем» (разбор вкладки «Друзья» 17.11.2026, п. 3): всем друзьям, кому сегодня ещё не подарено, — одним запросом;
// подарок тот же, что у sendGift (один в день каждому), раньше при 50 друзьях это было 50 нажатий.
export function sendGiftAll(db, u, now) {
  const day = dayKey(now);
  const put = db.prepare('INSERT OR IGNORE INTO gifts (from_id, to_id, day) VALUES (?, ?, ?)');
  let sent = 0;
  for (const { b } of db.prepare('SELECT b FROM friends WHERE a = ?').all(u.id)) sent += put.run(u.id, b, day).changes;
  if (!sent) fail('Сегодня всем уже подарено');
  u.stats.giftsSent = (u.stats.giftsSent || 0) + sent; // титул «Щедрое сердце»
  return { ok: true, sent };
}

// Забрать подарки: не больше 10 в сутки, подарки старше 2 дней сгорают.
export function claimGifts(db, u, now) {
  const day = dayKey(now);
  const yesterday = dayKey(now - 86400e3);
  const got = u.daily.giftsClaimed || 0;
  const left = FRIENDS.giftsPerDay - got;
  if (left <= 0) fail(`За сутки можно забрать не больше ${FRIENDS.giftsPerDay} подарков`);
  const rows = db.prepare('SELECT from_id, day FROM gifts WHERE to_id = ? AND claimed = 0 AND day IN (?, ?) LIMIT ?').all(u.id, day, yesterday, left);
  if (!rows.length) fail('Подарков нет');
  const mark = db.prepare('UPDATE gifts SET claimed = 1 WHERE from_id = ? AND to_id = ? AND day = ?');
  for (const r of rows) mark.run(r.from_id, u.id, r.day);
  u.daily.giftsClaimed = got + rows.length;
  const iskry = rows.length * FRIENDS.giftIskry;
  u.iskry += iskry;
  return { count: rows.length, iskry };
}

// коротко об игроке — для списков (друзья, заявки; с 20.11.2026 и «Кому подарить» — payments.js giftWho)
export const brief = (p) => ({
  id: p.id, nick: p.nick, level: p.level, trophies: p.trophies, power: p.power, avatar: p.profile.avatar, photo: shownPhoto(p),
  avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0, // карта-аватар преображена — её второй арт видят все
  title: titleName(p.profile.title), titleKey: p.profile.title || null, // ключ — для своей плашки титула (app.js titlePlate)
  champ: isSeasonChamp(p.id), // «#1 сезона» — первый по кубкам в прошлом сезоне (season.js; 27.11.2026)
  nickColor: !!p.profile.nickColor, lastSeen: p.lastSeen, frame: p.profile.frame || null,
  island: islandIndex(p.trophies),
  // лучший остров за всё время — по нему открыт обмен (trade.js checkSelf): сброс сезона его не закрывает, и кнопка
  // «Обмен» у друга, которого сброс опустил на Остров новичков, остаётся (26.11.2026)
  islandEver: islandEver(p),
});

// Поиск игрока по строке q (до 8 игроков, записи целиком): id, @ник в Telegram или ник в игре — точный и начало ника.
// Берут «Кому подарить» (payments.js giftWho, 20.11.2026) и «Кого позвать» в гильдию (guild-invite.js, 22.11.2026).
// Регистр: SQLite сам не различает его только у латиницы (NOCASE, LIKE), поэтому ник ищется ещё и как «мей», «Мей»,
// «МЕЙ» — по индексу ника, без чтения всех игроков. q — уже строка (её проверяет вызывающий).
const likeEsc = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
export function findPlayers(db, q) {
  const s = q.replace(/^@+/, '').trim();
  if (!s) return [];
  const ids = [];
  const push = (id) => { if (id && !ids.includes(id)) ids.push(id); };
  if (/^\d{1,15}$/.test(s)) push(db.prepare('SELECT id FROM users WHERE id = ?').get(Number(s))?.id);
  // @ник в Telegram — точное совпадение без учёта регистра (индекс users_tgname в db.js)
  for (const r of db.prepare("SELECT id FROM users WHERE lower(json_extract(data, '$.tg.username')) = ? LIMIT 3").all(s.toLowerCase())) push(r.id);
  const low = s.toLowerCase();
  const cases = [...new Set([s, low, low[0].toUpperCase() + low.slice(1), s.toUpperCase()])];
  const exact = db.prepare('SELECT id FROM users WHERE nick = ?');
  for (const v of cases) push(exact.get(v)?.id);
  if (!q.startsWith('@') && s.length >= 2) {
    const pre = db.prepare("SELECT id FROM users WHERE nick LIKE ? ESCAPE '\\' ORDER BY last_seen DESC LIMIT 8");
    for (const v of cases) for (const r of pre.all(`${likeEsc(v)}%`)) push(r.id);
  }
  return ids.slice(0, 8).map((id) => loadUser(db, id)).filter(Boolean);
}

// Место по трофеям в том же порядке, что и таблица (трофеи по убыванию, при равенстве — кто раньше пришёл),
// и сколько трофеев нужно, чтобы обойти того, кто прямо над тобой. range — только свой остров.
function trophyPlace(db, u, range = null) {
  const [lo, hi] = range || [-1e12, 1e12];
  const better = 'trophies >= ? AND trophies < ? AND (trophies > ? OR (trophies = ? AND id < ?))';
  const args = [lo, hi, u.trophies, u.trophies, u.id];
  const place = db.prepare(`SELECT COUNT(*) AS n FROM users WHERE ${better}`).get(...args).n + 1;
  const above = place > 1 ? db.prepare(`SELECT trophies FROM users WHERE ${better} ORDER BY trophies ASC, id DESC LIMIT 1`).get(...args) : null;
  const total = db.prepare('SELECT COUNT(*) AS n FROM users WHERE trophies >= ? AND trophies < ?').get(lo, hi).n;
  return { place, total, value: u.trophies, gap: above ? above.trophies - u.trophies + 1 : 0 };
}
const islandRange = (u) => { const i = islandIndex(u.trophies); return [ISLANDS[i].from, ISLANDS[i + 1]?.from ?? 1e12]; };

// Коротко для арены: место, сколько до следующего, топ-3 (аватарки), место на своём острове.
export function rankView(db, u) {
  const top3 = db.prepare('SELECT id FROM users ORDER BY trophies DESC, id LIMIT 3').all().map((r) => loadUser(db, r.id)).filter(Boolean).map(brief);
  const isl = trophyPlace(db, u, islandRange(u));
  return { ...trophyPlace(db, u), top3, island: { place: isl.place, total: isl.total } };
}

export function friendsView(db, u, now) {
  const day = dayKey(now);
  const yesterday = dayKey(now - 86400e3);
  const friends = db.prepare('SELECT b, since FROM friends WHERE a = ? ORDER BY since').all(u.id).map((r) => {
    const p = loadUser(db, r.b);
    if (!p) return null;
    return {
      ...brief(p), since: r.since,
      giftSent: !!db.prepare('SELECT 1 FROM gifts WHERE from_id = ? AND to_id = ? AND day = ?').get(u.id, p.id, day),
      tradeReadyAt: r.since + TRADE.friendDays * 86400e3,
    };
  }).filter(Boolean).sort((a, b) => b.lastSeen - a.lastSeen);
  const incoming = db.prepare('SELECT from_id FROM friend_requests WHERE to_id = ? ORDER BY created_at DESC').all(u.id)
    .map((r) => loadUser(db, r.from_id)).filter(Boolean).map(brief);
  const outgoing = db.prepare('SELECT to_id FROM friend_requests WHERE from_id = ? ORDER BY created_at DESC').all(u.id)
    .map((r) => loadUser(db, r.to_id)).filter(Boolean).map(brief);
  const gifts = db.prepare('SELECT COUNT(*) AS n FROM gifts WHERE to_id = ? AND claimed = 0 AND day IN (?, ?)').get(u.id, day, yesterday).n;
  return { friends, incoming, outgoing, gifts, giftsLeft: FRIENDS.giftsPerDay - (u.daily.giftsClaimed || 0), max: FRIENDS.max, code: u.id };
}

// Для значка на вкладке: сколько ждёт внимания.
// Подарки — только те, что сегодня ещё можно забрать (30.11.2026, хозяин игры прислал снимок: точки на «Друзья» и «Профиль»
// и «1» на конверте горели, а нажатие отвечало «За сутки можно забрать не больше 10 подарков»).
export function socialBadges(db, u, now) {
  const day = dayKey(now);
  const yesterday = dayKey(now - 86400e3);
  const left = Math.max(0, FRIENDS.giftsPerDay - (u.daily?.day === day ? u.daily.giftsClaimed || 0 : 0));
  const waiting = db.prepare('SELECT COUNT(*) AS n FROM gifts WHERE to_id = ? AND claimed = 0 AND day IN (?, ?)').get(u.id, day, yesterday).n;
  return {
    requests: db.prepare('SELECT COUNT(*) AS n FROM friend_requests WHERE to_id = ?').get(u.id).n,
    gifts: Math.min(waiting, left),
    trades: db.prepare("SELECT COUNT(*) AS n FROM trades WHERE to_id = ? AND status = 'pending' AND created_at > ?").get(u.id, now - TRADE.expireHours * 3600e3).n,
  };
}

// Лайк профилю — один раз навсегда (01.12.2026, хозяин игры: «сделай чтоб лайк пользователь мог ставить только один раз на один
// профиль»; до этого — раз в день). Прежние лайки — строка на день в таблице likes — тоже считаются: кто лайкал раньше, второго не поставит.
const hasLiked = (db, from, to) => !!db.prepare('SELECT 1 FROM likes WHERE from_id = ? AND to_id = ? LIMIT 1').get(from, to);

export function likePlayer(db, u, id, now) {
  if (id === u.id) fail('Себя лайкать нельзя');
  const p = loadUser(db, id);
  if (!p) fail('Игрок не найден');
  if (hasLiked(db, u.id, id)) fail('Ты уже лайкал этот профиль');
  db.prepare('INSERT INTO likes (from_id, to_id, day) VALUES (?, ?, ?)').run(u.id, id, dayKey(now));
  p.likes = (p.likes || 0) + 1;
  saveUser(db, p);
  return { likes: p.likes };
}

// Разовая чистка 01.12.2026 (хозяин игры: «убери повторные лайки у пользователей с основного»): от каждого игрока на профиль остаётся
// один лайк — первый, число у профиля — сколько разных игроков его лайкнули. Снятые строки — в таблице likes_repeat, прежние числа —
// в meta (метка шага): по ним можно вернуть. Титул «Любимица публики», полученный раньше, остаётся. Зовёт index.js при запуске, один раз.
export function likesOnce(db, now = Date.now()) {
  const flag = 'likes_once_20261201';
  if (getMeta(db, flag)) return null;
  db.exec('CREATE TABLE IF NOT EXISTS likes_repeat (from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (from_id, to_id, day))');
  db.exec(`INSERT OR IGNORE INTO likes_repeat SELECT from_id, to_id, day FROM likes
    WHERE EXISTS (SELECT 1 FROM likes f WHERE f.from_id = likes.from_id AND f.to_id = likes.to_id AND f.day < likes.day)`);
  const rows = db.prepare('DELETE FROM likes WHERE EXISTS (SELECT 1 FROM likes_repeat r WHERE r.from_id = likes.from_id AND r.to_id = likes.to_id AND r.day = likes.day)').run().changes;
  const n = new Map(db.prepare('SELECT to_id, COUNT(*) AS n FROM likes GROUP BY to_id').all().map((r) => [r.to_id, r.n]));
  const was = {};
  for (const { id } of db.prepare("SELECT id FROM users WHERE json_extract(data, '$.likes') > 0 UNION SELECT to_id AS id FROM likes").all()) {
    const p = loadUser(db, id), k = n.get(id) || 0;
    if (!p || (p.likes || 0) === k) continue;
    was[id] = p.likes || 0;
    p.likes = k;
    saveUser(db, p);
  }
  setMeta(db, flag, JSON.stringify({ at: now, rows, was }));
  const before = Object.values(was).reduce((a, b) => a + b, 0), after = Object.keys(was).reduce((a, id) => a + (n.get(Number(id)) || 0), 0);
  return { rows, profiles: Object.keys(was).length, cut: before - after };
}

export function backfillTrialBestWins(db) {
  if (getMeta(db, 'trial_best_wins_v1')) return;
  tx(db, () => {
    const wins = db.prepare(`SELECT COUNT(*) AS n FROM battles WHERE user_id = ? AND status = 'done'
      AND json_extract(meta, '$.result.trial.step') = ? AND json_extract(meta, '$.result.win') = 1
      AND json_extract(meta, '$.result.essence') > 0`);
    for (const { id } of db.prepare("SELECT id FROM users WHERE json_type(data,'$.trials') = 'object' AND json_extract(data,'$.trials.bestWins') IS NULL").all()) {
      const p = loadUser(db, id), best = trialBest(p);
      if (!best) continue;
      p.trials.bestWins = Math.max(trialBestWins(p, best), wins.get(id, best).n);
      saveUser(db, p);
    }
    setMeta(db, 'trial_best_wins_v1', 1);
  });
}

// ---------- «Лидеры»: босс дня и победы недели (18.11.2026, хозяин игры: «1 2 3 4 топ гильдий по уровню») ----------
// Результаты пишутся в свои таблицы (db.js: lb_boss, lb_week) в итоге боя (arena.js finishBattle). Считать их из battles на
// каждый запрос дорого: state и meta боя лежат в строке перед created_at, и SQLite дочитывал бы их у каждого боя за две недели.
const MSK = 3 * 3600e3;
const nextDayAt = (now) => (Math.floor((now + MSK) / 86400e3) + 1) * 86400e3 - MSK; // полночь по Москве — смена босса
const nextWeekAt = (now) => { const d = Math.floor((now + MSK) / 86400e3); return ((Math.floor((d + 3) / 7) + 1) * 7 - 3) * 86400e3 - MSK; }; // понедельник, как weekKey

// победа над боссом дня: в зачёт дня — лучший результат (выше ступень, при равной — меньше ходов; ходы — счётчик боя, как
// «ход N / 16» на экране). День и босс — по началу боя: начатый до полуночи бой — результат вчерашнего босса
export function lbBossWin(db, uid, b, now) {
  const day = dayKey(b.meta.createdAt || now), step = b.meta.trial.step, turns = b.state.turn || 0;
  const old = db.prepare('SELECT step, turns FROM lb_boss WHERE day = ? AND user_id = ?').get(day, uid);
  if (old && (old.step > step || (old.step === step && old.turns <= turns))) return;
  db.prepare(`INSERT INTO lb_boss (day, user_id, step, turns, at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (day, user_id) DO UPDATE SET step = excluded.step, turns = excluded.turns, at = excluded.at`).run(day, uid, step, turns, now);
}
// победа на арене (не дружеский бой, не Испытание, не тренировка обучения) — в счёт недели; при равенстве выше тот, кто набрал раньше
export function lbWeekWin(db, uid, now) {
  db.prepare(`INSERT INTO lb_week (week, user_id, wins, at) VALUES (?, ?, 1, ?)
    ON CONFLICT (week, user_id) DO UPDATE SET wins = wins + 1, at = excluded.at`).run(weekKey(now), uid, now);
}
// Бездна (03.12.2026, game/abyss.js): звёзды недели — пишется, когда их стало больше; неделя — та, в которую начат бой
export function lbAbyss(db, uid, wk, stars, now) {
  db.prepare(`INSERT INTO lb_abyss (week, user_id, stars, at) VALUES (?, ?, ?, ?)
    ON CONFLICT (week, user_id) DO UPDATE SET stars = excluded.stars, at = excluded.at WHERE excluded.stars > lb_abyss.stars`).run(wk, uid, stars, now);
}
// старые дни и недели — прочь (index.js: при запуске и раз в 6 часов, вместе с чисткой боёв)
export function lbPrune(db, now = Date.now()) {
  db.prepare('DELETE FROM lb_boss WHERE day < ?').run(dayKey(now - 2 * 86400e3));
  db.prepare('DELETE FROM lb_week WHERE week NOT IN (?, ?)').run(weekKey(now), weekKey(now - 7 * 86400e3));
  db.prepare('DELETE FROM lb_abyss WHERE week NOT IN (?, ?)').run(abyssWeekKey(now), abyssWeekKey(now - ABYSS_WEEK)); // неделя Бездны — с пятницы
}
// первый запуск после выкладки: сегодняшние победы над боссом и победы недели — из боёв (бои хранятся 14 дней), один раз
export function lbBackfill(db, now = Date.now()) {
  if (getMeta(db, 'lb_backfill_v1')) return 0;
  let n = 0;
  tx(db, () => {
    const dayStart = nextDayAt(now) - 86400e3, weekStart = nextWeekAt(now) - 7 * 86400e3;
    const rows = db.prepare("SELECT user_id, state, meta, updated_at FROM battles WHERE status = 'done' AND created_at >= ? ORDER BY updated_at");
    const known = db.prepare('SELECT 1 FROM users WHERE id = ?'); // у таблиц внешний ключ на users
    for (const r of rows.iterate(Math.min(dayStart, weekStart))) {
      const meta = JSON.parse(r.meta);
      if (!meta.result?.win || !known.get(r.user_id)) continue;
      if (meta.trial) {
        if ((meta.createdAt || 0) >= dayStart) { lbBossWin(db, r.user_id, { meta, state: JSON.parse(r.state) }, r.updated_at); n++; }
      } else if (!meta.friendly && !meta.pvp && !meta.opp?.tutorial && (meta.createdAt || 0) >= weekStart) { lbWeekWin(db, r.user_id, r.updated_at); n++; }
    }
    setMeta(db, 'lb_backfill_v1', 1);
  });
  return n;
}

export function leaderboards(db, u, kind, now) {
  const rowOf = (p, value, place) => ({ place, ...brief(p), value });
  const meRow = (extra) => ({ ...brief(u), ...extra });
  // «Босс дня»: сегодняшний босс; выше ступень, при равной — меньше ходов, при равных ходах — кто раньше
  if (kind === 'boss') {
    const day = dayKey(now), q = BOSSES[bossIndex(now)];
    const top = db.prepare('SELECT user_id, step, turns FROM lb_boss WHERE day = ? ORDER BY step DESC, turns, at LIMIT 100').all(day)
      .map((r, i) => ({ ...rowOf(loadUser(db, r.user_id), r.step, i + 1), turns: r.turns }));
    const mine = db.prepare('SELECT step, turns, at FROM lb_boss WHERE day = ? AND user_id = ?').get(day, u.id);
    const total = db.prepare('SELECT COUNT(*) AS n FROM lb_boss WHERE day = ?').get(day).n;
    const place = mine ? db.prepare('SELECT COUNT(*) AS n FROM lb_boss WHERE day = ? AND (step > ? OR (step = ? AND (turns < ? OR (turns = ? AND at < ?))))')
      .get(day, mine.step, mine.step, mine.turns, mine.turns, mine.at).n + 1 : 0;
    return { kind, boss: { id: q.id, name: q.name }, endsAt: nextDayAt(now), top, me: meRow({ place, total, value: mine?.step || 0, turns: mine?.turns || 0 }) };
  }
  // «Неделя»: победы на арене с понедельника по МСК; gap — сколько побед до места выше
  if (kind === 'week') {
    const wk = weekKey(now);
    const top = db.prepare('SELECT user_id, wins FROM lb_week WHERE week = ? ORDER BY wins DESC, at LIMIT 100').all(wk)
      .map((r, i) => rowOf(loadUser(db, r.user_id), r.wins, i + 1));
    const mine = db.prepare('SELECT wins, at FROM lb_week WHERE week = ? AND user_id = ?').get(wk, u.id);
    const total = db.prepare('SELECT COUNT(*) AS n FROM lb_week WHERE week = ?').get(wk).n;
    let place = 0, gap = 0;
    if (mine) {
      place = db.prepare('SELECT COUNT(*) AS n FROM lb_week WHERE week = ? AND (wins > ? OR (wins = ? AND at < ?))').get(wk, mine.wins, mine.wins, mine.at).n + 1;
      const above = place > 1 ? db.prepare('SELECT wins FROM lb_week WHERE week = ? ORDER BY wins DESC, at LIMIT 1 OFFSET ?').get(wk, place - 2) : null;
      gap = above ? above.wins - mine.wins + 1 : 0;
    }
    return { kind, endsAt: nextWeekAt(now), top, me: meRow({ place, total, value: mine?.wins || 0, gap }) };
  }
  // «Бездна»: звёзды этой недели Бездны (с пятницы 00:00 МСК, вместе со сменой баннера — abyssWeekKey в cards.js); при равных —
  // кто набрал раньше
  if (kind === 'abyss') {
    const wk = abyssWeekKey(now);
    const top = db.prepare('SELECT user_id, stars FROM lb_abyss WHERE week = ? ORDER BY stars DESC, at LIMIT 100').all(wk)
      .map((r, i) => rowOf(loadUser(db, r.user_id), r.stars, i + 1));
    const mine = db.prepare('SELECT stars, at FROM lb_abyss WHERE week = ? AND user_id = ?').get(wk, u.id);
    const total = db.prepare('SELECT COUNT(*) AS n FROM lb_abyss WHERE week = ?').get(wk).n;
    const place = mine ? db.prepare('SELECT COUNT(*) AS n FROM lb_abyss WHERE week = ? AND (stars > ? OR (stars = ? AND at < ?))')
      .get(wk, mine.stars, mine.stars, mine.at).n + 1 : 0;
    return { kind, endsAt: abyssWeekStart(now) + ABYSS_WEEK, max: ABYSS.floors.length * 9, top, me: meRow({ place, total, value: mine?.stars || 0 }) };
  }
  // «Гильдии»: по уровню, при равном — по опыту, дальше — кто раньше создан (закрыто, кому гильдии не открыты, — api.js)
  if (kind === 'guilds') {
    const n = '(SELECT COUNT(*) FROM guild_members m WHERE m.guild_id = g.id)';
    const view = (g, place) => ({ place, id: g.id, name: g.name, emblem: g.emblem, level: g.level, xp: g.xp, count: g.n, max: GUILD.max });
    const top = db.prepare(`SELECT g.id, g.name, g.emblem, g.level, g.xp, ${n} AS n FROM guilds g ORDER BY g.level DESC, g.xp DESC, g.created_at, g.id LIMIT 100`).all()
      .map((g, i) => view(g, i + 1));
    const total = db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n;
    const my = db.prepare(`SELECT g.id, g.name, g.emblem, g.level, g.xp, g.created_at, ${n} AS n FROM guild_members gm JOIN guilds g ON g.id = gm.guild_id WHERE gm.user_id = ?`).get(u.id);
    if (!my) return { kind, top, me: { place: 0, total } };
    const place = db.prepare('SELECT COUNT(*) AS n FROM guilds WHERE level > ? OR (level = ? AND (xp > ? OR (xp = ? AND (created_at < ? OR (created_at = ? AND id < ?)))))')
      .get(my.level, my.level, my.xp, my.xp, my.created_at, my.created_at, my.id).n + 1;
    return { kind, top, me: { ...view(my, place), total } };
  }
  if (kind === 'trials') {
    const scores = [];
    for (const row of db.prepare(`SELECT id, json_extract(data,'$.trials') AS trials,
      json_extract(data,'$.stats.trialWins') AS wins FROM users WHERE json_type(data,'$.trials') = 'object'`).iterate()) {
      const p = { trials: JSON.parse(row.trials), stats: { trialWins: row.wins } };
      const step = trialBest(p);
      if (step) scores.push({ id: row.id, step, wins: trialBestWins(p, step) });
    }
    scores.sort((a, b) => b.step - a.step || b.wins - a.wins || a.id - b.id);
    const top = scores.slice(0, 100).map((s, i) => ({ ...rowOf(loadUser(db, s.id), s.step, i + 1), stepWins: s.wins }));
    const i = scores.findIndex(s => s.id === u.id);
    return { kind, top, me: meRow({ place: i + 1, total: scores.length, value: scores[i]?.step || 0, stepWins: scores[i]?.wins || 0 }) };
  }
  if (kind === 'friends') {
    const ids = [u.id, ...db.prepare('SELECT b FROM friends WHERE a = ?').all(u.id).map((r) => r.b)];
    const list = ids.map((id) => loadUser(db, id)).filter(Boolean).sort((a, b) => b.trophies - a.trophies || a.id - b.id);
    const k = list.findIndex((p) => p.id === u.id);
    const gap = k > 0 ? list[k - 1].trophies - u.trophies + 1 : 0;
    return { kind, unit: 'трофеи', top: list.map((p, i) => rowOf(p, p.trophies, i + 1)), me: meRow({ place: k + 1, value: u.trophies, gap, total: list.length }) };
  }
  if (kind === 'island') {
    const range = islandRange(u);
    const i = islandIndex(u.trophies);
    const rows = db.prepare('SELECT id FROM users WHERE trophies >= ? AND trophies < ? ORDER BY trophies DESC, id LIMIT 100').all(...range);
    const top = rows.map((r, k) => { const p = loadUser(db, r.id); return rowOf(p, p.trophies, k + 1); });
    return { kind, unit: 'трофеи', island: { index: i, name: ISLANDS[i].name }, top, me: meRow(trophyPlace(db, u, range)) };
  }
  if (kind === 'collection') {
    const rows = db.prepare("SELECT id, COALESCE(json_extract(data, '$.stats.collection'), 0) AS c FROM users ORDER BY c DESC, trophies DESC LIMIT 100").all();
    const mine = u.stats.collection || 0;
    const place = db.prepare("SELECT COUNT(*) AS n FROM users WHERE COALESCE(json_extract(data, '$.stats.collection'), 0) > ?").get(mine).n + 1;
    const total = CARDS.filter((c) => !c.special).length;
    return { kind, unit: `карт из ${total}`, top: rows.map((r, i) => rowOf(loadUser(db, r.id), r.c, i + 1)), me: meRow({ place, value: mine }) };
  }
  // «Лайки» — за всё время (03.12.2026, хозяин игры: «за неделю эт бред у нас же не сбрасывается лайки сделай, за все время»; до этого
  // считались лайки с понедельника). Число — как у профиля: сколько разных игроков его лайкнули (лайк — один раз навсегда, likePlayer).
  // При равном числе выше тот, кто набрал его раньше (день последнего лайка), дальше — по id. Место и «из N» — у каждого, у кого
  // есть лайки, а не только у первой сотни; gap — сколько лайков до места выше. Считаются строки: в таблице их по одной на пару
  // «кто → кого» (повторы убрал likesOnce, новый повтор не даёт likePlayer) — запрос идёт по одному индексу likes_to, без чтения
  // самой таблицы (60 000 лайков — 6 мс; счёт разных from_id — 26 мс). Строка про игрока, которого в базе нет, в топ не идёт
  if (kind === 'likes') {
    const all = db.prepare(`SELECT to_id, n, last FROM (SELECT to_id, COUNT(*) AS n, MAX(day) AS last FROM likes GROUP BY to_id) g
      WHERE EXISTS (SELECT 1 FROM users WHERE id = g.to_id) ORDER BY n DESC, last, to_id`).all();
    const k = all.findIndex((r) => r.to_id === u.id);
    const mine = k >= 0 ? all[k].n : 0;
    const gap = k > 0 ? all[k - 1].n - mine + 1 : 0;
    return { kind, unit: 'лайков за всё время', top: all.slice(0, 100).map((r, i) => rowOf(loadUser(db, r.to_id), r.n, i + 1)),
      me: meRow({ place: k + 1, total: all.length, value: mine, gap }) };
  }
  const top = db.prepare('SELECT id FROM users ORDER BY trophies DESC, id LIMIT 100').all().map((r, i) => { const p = loadUser(db, r.id); return rowOf(p, p.trophies, i + 1); });
  return { kind: 'trophies', unit: 'трофеи', top, me: meRow(trophyPlace(db, u)) };
}

// сколько тянок редкости открыто из всех (кольца Legendary и Mythic в статистике карточки игрока)
const rareOf = (p, r) => { const all = CARDS.filter((c) => !c.special && c.rarity === r); return [all.filter((c) => p.cards[c.id]?.u).length, all.length]; };

// Карточка игрока для другого игрока: витрина, статистика и что с ним можно сделать.
export function playerCard(db, viewer, id, now) {
  const p = loadUser(db, id);
  if (!p) fail('Игрок не найден');
  const friend = areFriends(db, viewer.id, id);
  const since = friend ? friendSince(db, viewer.id, id) : null;
  const requested = !!db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(viewer.id, id);
  const theyAsked = !!db.prepare('SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?').get(id, viewer.id);
  const liked = hasLiked(db, viewer.id, id);
  return {
    ...brief(p), best: p.stats.best, island: ISLANDS[islandIndex(p.trophies)].name,
    wins: p.stats.wins, battles: p.stats.battles, likes: p.likes || 0, bestStreak: p.stats.bestStreak || 0, defWins: p.stats.defWins || 0,
    trialWins: p.stats.trialWins || 0, trialBest: trialBest(p), abyssWins: p.stats.abyssWins || 0, abyssBest: p.stats.abyssBest || 0, legendary: rareOf(p, 'legendary'), mythic: rareOf(p, 'mythic'),
    showcase: p.profile.showcase.map((cid) => ({ id: cid, ...cardView(p, cid) })),
    team: p.team.ids.map((cid) => ({ id: cid, ...cardView(p, cid) })),
    captain: p.team.captain || null,
    collection: p.stats.collection || 0, total: CARDS.filter((c) => !c.special).length, frame: p.profile.frame,
    bg: p.profile.bg || null, stage: p.profile.stage || null, // фон профиля и витрина из акции (26.11.2026, public/cosmetics.js)
    me: viewer.id === id, friend, requested, theyAsked, since,
    createdAt: p.createdAt || null, // «в игре N дней» в карточке игрока (18.11.2026)
    liked, likedToday: liked, // likedToday — для игры, открытой до 01.12.2026: по нему она гасит кнопку
    tradeReadyAt: since ? since + TRADE.friendDays * 86400e3 : null,
  };
}
