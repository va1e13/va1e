// Полный сброс игрока (12.11.2026, по слову хозяина игры: «сбрось фулл мой акк va1le», «и @zaldrizass sas в игре тоже»).
// Всё игровое становится как у только что пришедшего: стартовые карты и крутки, обучение с начала, кубки, уровень,
// задания, отметки о покупках, подписка на канал — заново; подарок новичкам — если идёт акция (promo). Связи с другими
// игроками (друзья, заявки, подарки, обмены, лайки, вызовы, его приглашённые) и его бои снимаются. Остаются: id и ник,
// язык, свой код реф-ссылки (иначе прежняя числовая ссылка снова начала бы приглашать), оплаченный «Блеск», если он ещё
// действует, журнал платежей — строки purchases и transactions (на них ссылки базы и отчёт «Оплаты») — и аналитика:
// дата регистрации, дни входа и «первые шаги» прежние, так что в сводках сброшенный аккаунт не считается новичком.
// Прежняя строка игрока целиком — в meta под ключом backupKey: по ней сброс можно отменить.
import { getMeta, setMeta, loadUser, saveUser } from '../db.js';
import { newUser, islandGot, islandIndex, trophiesMoved } from './user.js';
import { isFounders, byUsername } from './referral.js';
import { promoGift } from './promo.js';
import { dropPlayer, clearGuildWait } from './guild.js';

export function resetPlayer(db, id, backupKey, now = Date.now(), { promo = false } = {}) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!row) return null;
  const old = loadUser(db, id);
  setMeta(db, backupKey, JSON.stringify({ at: now, row }));
  const tg = old.tg || {};
  const u = newUser({ id, tg: { first_name: tg.first, username: tg.username, is_premium: tg.premium, language_code: tg.lang }, now, founders: isFounders(db, now) });
  u.nick = old.nick;
  if (old.lang) u.lang = old.lang;
  if (old.ref?.code) u.ref.code = old.ref.code;
  if (old.sub?.until > now) u.sub = old.sub;
  if (promo) promoGift(u, now);
  saveUser(db, u);
  dropPlayer(db, id, now); // гильдия (game/guild.js): выходит из неё; был главой — главенство переходит, был один — гильдия удаляется
  const both = (table, a = 'from_id', b = 'to_id') => db.prepare(`DELETE FROM ${table} WHERE ${a} = ? OR ${b} = ?`).run(id, id);
  db.prepare('DELETE FROM world_chat WHERE user_id = ?').run(id);
  both('battles', 'user_id', 'opp_id');
  both('battles', 'ally_id', 'opp2_id'); // бои 2 на 2, где он второй игрок стороны
  both('friends', 'a', 'b');
  for (const t of ['friend_requests', 'gifts', 'trades', 'likes', 'duel_invites']) both(t);
  for (const t of ['lb_boss', 'lb_week', 'lb_abyss']) db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(id); // «Лидеры»: босс дня, неделя
  // те, кого он приглашал, остаются без пригласившего: наград за них сброшенный аккаунт не получит
  for (const { id: fid } of db.prepare('SELECT id FROM users WHERE referrer_id = ?').all(id)) {
    const f = loadUser(db, fid);
    if (!f) continue;
    f.referrerId = null;
    if (f.ref) f.ref.by = null;
    saveUser(db, f);
  }
  if (getMeta(db, `pendref:${id}`)) setMeta(db, `pendref:${id}`, '');
  return { id };
}

// Разовый шаг при запуске сервера (index.js, в транзакции): сброс аккаунтов, которые назвал хозяин игры. Игрок ищется по
// нику в Telegram; такого нет — по нику в игре, если он назван. Ник в игре назван, а у найденного по Telegram он другой —
// не трогаем: это может быть не тот человек. Игрок не найден — метка не ставится, шаг повторится при следующем запуске.
export const RESETS_20261112 = [{ username: 'va1le' }, { username: 'zaldrizass', nick: 'sas' }];
export function resetNamed(db, list = RESETS_20261112, now = Date.now(), opts = {}) {
  const out = [];
  for (const { username, nick } of list) {
    const flag = `reset_${username}_20261112`;
    if (getMeta(db, flag)) continue;
    let id = byUsername(db, username);
    let by = 'username';
    if (id && nick && String(loadUser(db, id).nick || '').toLowerCase() !== nick.toLowerCase()) { out.push({ username, found: true, mismatch: true }); continue; }
    if (!id && nick) {
      const r = db.prepare('SELECT id FROM users WHERE nick = ?').get(nick);
      id = r ? r.id : null;
      by = 'nick';
    }
    if (!id) { out.push({ username, found: false }); continue; }
    resetPlayer(db, id, `${flag}_backup`, now, opts);
    setMeta(db, flag, now);
    out.push({ username, found: true, by });
  }
  return out;
}

// Разовый шаг 14.11.2026 (закрытый тест гильдий, хозяин игры: «сбрось лимиты игроку vale, чтобы он мог вступить в
// гильдию»): у названного игрока снимается пауза после выхода из гильдии. Игрок ищется как в resetNamed — по нику в
// Telegram; такого нет — по нику в игре (если с таким ником ровно один игрок). Шаг делается один раз, нашёлся игрок
// или нет: метка guild_wait_lift_<ник Telegram>_20261114 с итогом. Дальше паузу снимают из админки в игре
// («Снять паузу гильдии»).
export const WAIT_LIFTS_20261114 = [{ username: 'va1le', nick: 'Vale' }];
export function liftGuildWaitNamed(db, list = WAIT_LIFTS_20261114, now = Date.now()) {
  const out = [];
  for (const { username, nick } of list) {
    const flag = `guild_wait_lift_${username}_20261114`;
    if (getMeta(db, flag)) continue;
    let id = byUsername(db, username);
    let by = 'username';
    if (!id && nick) {
      const rows = db.prepare('SELECT id FROM users WHERE nick = ? COLLATE NOCASE').all(nick);
      id = rows.length === 1 ? rows[0].id : null;
      by = 'nick';
    }
    const u = id ? loadUser(db, id) : null;
    const lifted = !!u && clearGuildWait(u);
    if (lifted) saveUser(db, u);
    setMeta(db, flag, JSON.stringify({ at: now, id: u ? u.id : null, lifted }));
    out.push({ username, found: !!u, by, id: u ? u.id : null, nick: u ? u.nick : null, lifted });
  }
  return out;
}

// Разовый шаг 01.12.2026 (хозяин игры: «дай killm в боте 3300 кубков у нее ща 4200»): названному игроку — столько кубков, будто сброс
// сезона поставил его на этот остров: пол сезона, лучший остров сезона и непоказанные итоги — по новым кубкам (с прежним полом
// первый же бой вернул бы 4 200). Лучшие кубки за всё время, полученные награды за острова и путь наград не трогаются. Игрок — по id
// Telegram; кубков уже столько или меньше — не трогаем. Один раз, нашёлся игрок или нет: метка cups_set_<id>_20261201, в ней —
// что было (по ней можно вернуть).
export const CUPS_20261201 = [{ id: 5079147458, cups: 3300 }];
export function setCupsNamed(db, list = CUPS_20261201, now = Date.now()) {
  const out = [];
  for (const { id, cups } of list) {
    const flag = `cups_set_${id}_20261201`;
    if (getMeta(db, flag)) continue;
    const u = loadUser(db, id);
    const was = u ? { trophies: u.trophies, island: u.stats.island, islandGot: u.stats.islandGot ?? null, islandDue: u.stats.islandDue ?? null, bestIsland: u.season?.bestIsland ?? null } : null;
    const set = !!u && u.trophies > cups;
    if (set) {
      u.stats.islandGot = islandGot(u); // до какого острова награды получены — до того, как опустится пол сезона
      u.trophies = cups;
      u.stats.island = islandIndex(cups);
      if (u.stats.islandDue !== undefined && u.stats.island <= u.stats.islandDue) delete u.stats.islandDue;
      if (u.season) u.season.bestIsland = Math.min(u.season.bestIsland, u.stats.island);
      if (u.seasonReport && u.seasonReport.trophiesAfter === was.trophies) {
        u.seasonReport.trophiesAfter = cups;
        if (u.seasonReport.start) u.seasonReport.start.island = u.stats.island;
      }
      trophiesMoved(u, was.trophies);
      saveUser(db, u);
    }
    setMeta(db, flag, JSON.stringify({ at: now, found: !!u, set, cups, was }));
    out.push({ id, found: !!u, set, nick: u ? u.nick : null, was: was?.trophies ?? null, cups });
  }
  return out;
}

// Разовый шаг 02.12.2026 (хозяин игры: «выдай пользователю unlucky 23 кубка»): названному игроку — прибавка кубков. Меняются только
// кубки (и лучшие кубки за всё время, если новые выше) — как за отбитую атаку: пол сезона, остров и награды за прибытие не трогаются;
// перейдён порог острова — прибытие с наградой засчитает следующий бой игрока, как всегда. Игрок — по id Telegram или по имени,
// регистр не важен: сначала ник в игре целиком (он в базе один на игрока — хозяин называет игроков так, как их видно в игре), нет
// такого — ник в Telegram целиком, нет и его — тот, у кого имя входит в ник. Подошёл ровно один — выдаём; никто или несколько — не
// трогаем никого, владельцу уходит, кто подошёл. Один раз, выдано или нет: метка cups_add_<id или имя>_20261202, в ней — кто подошёл
// и сколько кубков у него было (по ней можно вернуть).
export const CUPS_ADD_20261202 = [{ name: 'unlucky', add: 23 }];
export function addCupsNamed(db, list = CUPS_ADD_20261202, now = Date.now()) {
  const out = [];
  for (const { id, name, add } of list) {
    const key = id ?? String(name ?? '').trim().toLowerCase();
    const flag = `cups_add_${key}_20261202`;
    if (getMeta(db, flag)) continue;
    let ids = id ? [id] : [];
    if (!id && key) {
      const rows = db.prepare("SELECT id, nick, json_extract(data, '$.tg.username') AS un FROM users ORDER BY id").all()
        .map((r) => ({ id: Number(r.id), nick: String(r.nick || '').toLowerCase(), un: String(r.un || '').toLowerCase() }));
      const steps = [(r) => r.nick === key, (r) => r.un === key, (r) => r.nick.includes(key) || r.un.includes(key)];
      for (const fits of steps) { ids = rows.filter(fits).map((r) => r.id); if (ids.length) break; }
    }
    const found = ids.map((x) => loadUser(db, x)).filter(Boolean);
    const who = found.slice(0, 8).map((p) => ({ id: p.id, nick: p.nick, username: p.tg?.username || '', trophies: p.trophies, best: p.stats?.best ?? null }));
    const u = found.length === 1 ? found[0] : null;
    if (u) {
      u.trophies = Math.max(0, u.trophies + add);
      u.stats.best = Math.max(u.stats.best || 0, u.trophies);
      trophiesMoved(u, who[0].trophies);
      saveUser(db, u);
    }
    setMeta(db, flag, JSON.stringify({ at: now, add, set: !!u, n: found.length, who }));
    out.push({ key, add, set: !!u, n: found.length, who, id: u ? u.id : null, nick: u ? u.nick : null, was: u ? who[0].trophies : null, now: u ? u.trophies : null });
  }
  return out;
}
