// Рефералка: друг засчитывается, когда стал активным (дошёл до острова «Пляжный» и играл в 3 разных дня — REFERRAL.activation),
// награда приходит пригласившему через 24 часа после активации.

import { REFERRAL, ISLANDS, plural } from '../config.js';
import { randomInt } from 'node:crypto';
import { getMeta, setMeta, loadUser, saveUser } from '../db.js';
import { grant, islandEver } from './user.js';
import { makeFriends } from './social.js';
import { tr } from '../i18n.js';

// Приглашение друга: «Позвать друга» в профиле → share/prepare { kind: 'invite' } → Telegram.WebApp.shareMessage —
// картинка, подпись с подарком другу и кнопка со ссылкой. Картинку собирает promo/telegram/make.py (на ней нарисовано
// число круток из REFERRAL.invitee); заменил — подними v: Telegram и Cloudflare держат картинку по адресу.
export const INVITE_IMAGE = '/visuals/bot/ref-invite.jpg?v=3'; // 20.11.2026 — веер из билетов игры (ticket-verse)
export const INVITE_IMAGE_EN = '/visuals/bot/ref-invite-en.jpg?v=3'; // английская версия (promo/telegram/make.py en)

export function inviteMessage(link, imageUrl, lang = 'ru') {
  const t = (s) => tr(s, lang); // по частям: подарок, подпись, кнопка — ключи в server/i18n-en.js
  const { ticketsVerse: n, iskry } = REFERRAL.invitee;
  const gifts = [n && t(`${n} ${plural(n, 'крутка', 'крутки', 'круток')} баннера`), iskry && t(`${iskry.toLocaleString(lang === 'en' ? 'en-US' : 'ru-RU')} ${plural(iskry, 'искра', 'искры', 'искр')}`)]
    .filter(Boolean).join(t(' и '));
  return {
    type: 'photo', photo_url: imageUrl, thumbnail_url: imageUrl, parse_mode: 'HTML',
    caption: t(`<b>Залетай в UWU!</b>\nСобирай тянок из любимых аниме, качай их Красоту и побеждай на подиуме.\n\nПо моей ссылке — ${gifts} в подарок.`),
    reply_markup: { inline_keyboard: [[{ text: t('Забрать подарок'), url: link }]] },
  };
}

export function launchAt(db) {
  return Number(getMeta(db, 'launch_at')) || Date.now();
}
export function isFounders(db, now = Date.now()) {
  return now < launchAt(db) + REFERRAL.foundersWeeks * 7 * 86400e3;
}

// start_param из Telegram: «ref_123456».
export function parseRef(startParam) {
  const m = /^ref_(\d{1,15})$/.exec(String(startParam || ''));
  return m ? Number(m[1]) : null;
}

// Сменённая ссылка (12.11.2026): у игрока с кодом u.ref.code приглашает только «ref_<код>» (meta refcode:<код> → id),
// а прежняя числовая ссылка никого к нему не привязывает — новичок по ней получает один подарок приглашённого.
// Так сделано после того, как числовая ссылка владельца попала в рекламный пост: все пришедшие становились его
// приглашёнными и друзьями. Пост обещал подарок по ссылке — обещание остаётся в силе.
const CODE_RE = /^ref_([A-Za-z][A-Za-z0-9]{5,23})$/;

// Чей это код: { id } — пригласивший; { gift: true } — ссылку её хозяин сменил: подарок без пригласившего; null — не код.
export function resolveRef(db, startParam) {
  const s = String(startParam || '');
  const num = parseRef(s);
  if (num) {
    const inviter = loadUser(db, num);
    if (!inviter) return null;
    return inviter.ref?.code ? { gift: true } : { id: num };
  }
  const m = CODE_RE.exec(s);
  if (!m) return null;
  const id = Number(getMeta(db, `refcode:${m[1].toLowerCase()}`)) || 0;
  return id ? { id } : null;
}

// Гость (вход без Telegram, id с 900 000 000 001 — api.js) приглашённым другом не считается: гостей можно завести
// сколько угодно, а за друзей дают Legendary и Mythic. И уже созданные гости наград пригласившему не приносят.
const GUEST_FROM = 9e11;

export function attachReferrer(db, u, refId) {
  if (!refId || refId === u.id || u.referrerId || u.id >= GUEST_FROM) return false;
  const inviter = loadUser(db, refId);
  if (!inviter) return false;
  u.referrerId = refId;
  u.ref.by = refId;
  grant(u, REFERRAL.invitee, 'invitee');
  makeFriends(db, u.id, refId, Date.now()); // пригласивший сразу в друзьях
  return true;
}

// Подарок приглашённого без пригласившего — по ссылке, которую её хозяин сменил (resolveRef → gift).
export function inviteeGift(u) {
  if (u.referrerId || u.ref.gift || u.id >= GUEST_FROM) return false;
  u.ref.gift = true;
  grant(u, REFERRAL.invitee, 'invitee');
  return true;
}

// Новая ссылка игроку: код из 8 знаков (первая — буква, без похожих 0/o, 1/l/i). Прежний код и числовая ссылка
// приглашать перестают. Игрока сохраняет вызывающий.
const CODE_FIRST = 'abcdefghjkmnpqrstuvwxyz';
const CODE_REST = `${CODE_FIRST}23456789`;
export function resetRefCode(db, u) {
  let code;
  do {
    code = CODE_FIRST[randomInt(CODE_FIRST.length)] + Array.from({ length: 7 }, () => CODE_REST[randomInt(CODE_REST.length)]).join('');
  } while (getMeta(db, `refcode:${code}`));
  if (u.ref.code) setMeta(db, `refcode:${u.ref.code}`, '');
  u.ref.code = code;
  setMeta(db, `refcode:${code}`, u.id);
  return code;
}

// Чистка «друзей по ссылке» 12.11.2026. Числовая реф-ссылка хозяина игры стояла в рекламном посте канала KameCard,
// и все пришедшие по ней становились его приглашёнными и друзьями; он попросил: «убери всех моих друзей и смени мою
// реф ссылку». clearSocial снимает у игрока всех друзей, отвязывает его приглашённых (подарок приглашённого остаётся
// у них) и выдаёт ему новый код ссылки. Что было — в meta под ключом backupKey: по ней restoreSocial всё возвращает.
export function clearSocial(db, id, backupKey, now = Date.now()) {
  const u = loadUser(db, id);
  if (!u) return null;
  const friends = db.prepare('SELECT b, since FROM friends WHERE a = ?').all(id);
  const referred = db.prepare('SELECT id FROM users WHERE referrer_id = ?').all(id).map((r) => r.id);
  setMeta(db, backupKey, JSON.stringify({ at: now, id, friends: friends.map((f) => [f.b, f.since]), referred }));
  db.prepare('DELETE FROM friends WHERE a = ? OR b = ?').run(id, id);
  for (const fid of referred) {
    const f = loadUser(db, fid);
    if (!f) continue;
    f.referrerId = null;
    if (f.ref) f.ref.by = null;
    saveUser(db, f);
  }
  resetRefCode(db, u);
  saveUser(db, u);
  return { friends: friends.length, referred: referred.length };
}

// Обратно: друзья и приглашённые — из сохранённого, свой код ссылки снят (числовая ссылка снова приглашает).
// idFallback — чьё это сохранение, если в нём самом id нет (так записала первая чистка).
export function restoreSocial(db, backupKey, idFallback = 0) {
  const raw = getMeta(db, backupKey);
  if (!raw) return null;
  const b = JSON.parse(raw);
  const id = b.id || idFallback;
  const u = id && loadUser(db, id);
  if (!u) return null;
  const ins = db.prepare('INSERT OR IGNORE INTO friends (a, b, since) VALUES (?, ?, ?)');
  let friends = 0;
  for (const [fid, since] of b.friends || []) {
    if (!loadUser(db, fid)) continue;
    ins.run(id, fid, since);
    ins.run(fid, id, since);
    friends += 1;
  }
  let referred = 0;
  for (const fid of b.referred || []) {
    const f = loadUser(db, fid);
    if (!f || f.referrerId) continue;
    f.referrerId = id;
    if (f.ref) f.ref.by = id;
    saveUser(db, f);
    referred += 1;
  }
  if (u.ref?.code) {
    setMeta(db, `refcode:${u.ref.code}`, '');
    delete u.ref.code;
    saveUser(db, u);
  }
  return { friends, referred };
}

// Чья числовая ссылка разошлась по посту: пригласивший, к которому с 19:00 МСК 12.11.2026 (пост вышел в 19:01)
// привязалось больше всего новичков — не меньше LEAK_MIN и хотя бы втрое больше, чем к следующему. Явного нет — null.
const LEAK_SINCE = Date.UTC(2026, 10, 12, 16, 0);
const LEAK_MIN = 5;
export function leakedInviter(db, since = LEAK_SINCE) {
  const rows = db.prepare('SELECT referrer_id AS id, COUNT(*) AS n FROM users WHERE created_at >= ? AND referrer_id IS NOT NULL GROUP BY referrer_id ORDER BY n DESC LIMIT 2').all(since);
  if (!rows.length || rows[0].n < LEAK_MIN) return null;
  if (rows[1] && rows[1].n * 3 > rows[0].n) return null;
  return rows[0].id;
}

// Разовый шаг при запуске (index.js, в транзакции). Первая чистка (метка owner_ref_reset_20261112) прошла по OWNER_ID
// сервера, а ссылка в посте оказалась другого аккаунта: у OWNER_ID сняли троих друзей, а поток новичков остался.
// Здесь аккаунту OWNER_ID всё возвращается, а чистится аккаунт хозяина игры. Какой именно, он назвал сам: «мой аккаунт
// va1le» (ник в Telegram); игрока с таким ником нет — берётся тот, к кому идёт поток (leakedInviter). Чистить некого —
// ничего не делает и метку не ставит: попробует при следующем запуске.
const LEAK_USERNAME = 'va1le';
export function byUsername(db, username) { // как в админке: ник Telegram лежит в данных игрока, регистр не важен
  const row = db.prepare("SELECT id FROM users WHERE lower(json_extract(data, '$.tg.username')) = ? ORDER BY last_seen DESC LIMIT 1").get(String(username).toLowerCase());
  return row ? row.id : null;
}
export function leakFix(db, ownerId, now = Date.now()) {
  const DONE = 'ref_leak_fix_20261112';
  if (getMeta(db, DONE)) return null;
  const flow = leakedInviter(db);
  const named = byUsername(db, LEAK_USERNAME);
  const target = named || flow;
  if (!target) return { found: false };
  let undone = null;
  if (ownerId && target !== ownerId && getMeta(db, 'owner_ref_reset_20261112')) undone = restoreSocial(db, 'owner_ref_backup_20261112', ownerId);
  const cleared = clearSocial(db, target, 'ref_leak_backup_20261112', now);
  setMeta(db, DONE, now);
  return { found: true, by: named ? 'username' : 'flow', flow: flow === target, ...cleared, undone };
}

// Друг засчитан (true — только что): дошёл до острова REFERRAL.activation.island и играл REFERRAL.activation.days разных
// дней. Остров — лучший за всё время (user.js islandEver: записанное концом своего боя и нынешние кубки): кубки растут и без
// своего боя (отбитые атаки — arena.js), а у пригласившего на экране стоят именно кубки друга. Зовётся на каждый запрос
// самого друга (api.js getOrCreate), в конце его боя (arena.js finishBattle) и когда в игру заходит пригласивший
// (processInviter). До 16.11.2026 — только в конце боя на арене или в Испытании: друг дошёл до Пляжного, а третий день
// просто зашёл в игру — и не засчитывался, хотя у пригласившего было «кубки 300/300 · дни 3/3» (жалоба игрока
// основного бота).
export function checkActivation(db, u, now = Date.now()) {
  if (!u.referrerId || !u.ref || u.ref.activatedAt) return false;
  const { island, days } = REFERRAL.activation;
  const reached = islandEver(u); // лучший остров за всё время: сброс сезона уже пройденное не отменяет
  if (reached < island || (u.playDays?.length || 0) < days) return false;
  u.ref.activatedAt = now;
  u.ref.rewardAt = now + REFERRAL.delayHours * 3600e3;
  return true;
}

// Вызывается, когда пригласивший заходит в игру: засчитываем друзей, которые выполнили условия и с тех пор не заходили,
// и выдаём созревшие награды (не больше maxActivationsPerDay в день).
export function processInviter(db, u, now = Date.now()) {
  const rows = db.prepare('SELECT id FROM users WHERE referrer_id = ? AND id < ?').all(u.id, GUEST_FROM);
  const granted = [];
  const day = new Date(now + 3 * 3600e3).toISOString().slice(0, 10);
  if (u.ref.dayN.day !== day) u.ref.dayN = { day, n: 0 };
  const mult = isFounders(db, now) ? REFERRAL.foundersMult : 1;
  for (const { id } of rows) {
    const f = loadUser(db, id);
    if (!f) continue;
    if (checkActivation(db, f, now)) saveUser(db, f); // награда за него — как всегда, через сутки
    if (u.ref.dayN.n >= REFERRAL.maxActivationsPerDay) continue;
    if (!f.ref.activatedAt || f.ref.rewarded || f.ref.rewardAt > now) continue;
    f.ref.rewarded = true;
    saveUser(db, f);
    u.ref.dayN.n += 1;
    u.ref.actives += 1;
    const got = grant(u, REFERRAL.perActive, `ref-${id}`, mult);
    granted.push({ friend: f.nick, ...got });
    for (const tier of REFERRAL.tiers) {
      if (u.ref.actives >= tier.n && !u.ref.tiers.includes(tier.n)) {
        u.ref.tiers.push(tier.n);
        granted.push({ tier: tier.n, ...grant(u, tier.reward, `tier-${tier.n}`) });
      }
    }
  }
  return granted;
}

export function refView(db, u, now = Date.now()) {
  const rows = db.prepare('SELECT id FROM users WHERE referrer_id = ?').all(u.id);
  const friends = rows.map(({ id }) => loadUser(db, id)).filter(Boolean).map((f) => ({
    nick: f.nick,
    // до острова друг уже доходил (сброс сезона мог увести кубки вниз) — шкала кубков полная, как и считает зачёт
    trophies: islandEver(f) >= REFERRAL.activation.island ? ISLANDS[REFERRAL.activation.island].from : Math.min(f.trophies, ISLANDS[REFERRAL.activation.island].from),
    days: Math.min(f.playDays.length, REFERRAL.activation.days),
    state: f.ref.rewarded ? 'done' : f.ref.activatedAt ? 'pending' : 'progress',
    rewardAt: f.ref.rewardAt,
  }));
  return {
    actives: u.ref.actives, friends,
    tiers: REFERRAL.tiers.map((t) => ({ n: t.n, text: t.text, done: u.ref.tiers.includes(t.n) })),
    founders: isFounders(db, now), mult: isFounders(db, now) ? REFERRAL.foundersMult : 1,
    perActive: REFERRAL.perActive, invitee: REFERRAL.invitee,
    activation: { ...REFERRAL.activation, trophies: ISLANDS[REFERRAL.activation.island].from, islandName: ISLANDS[REFERRAL.activation.island].name },
  };
}

// Доля с покупок друга — пригласившему.
export function purchaseShare(db, buyer, iskry) {
  if (!buyer.referrerId) return;
  const inviter = loadUser(db, buyer.referrerId);
  if (!inviter) return;
  inviter.iskry += Math.floor(iskry * REFERRAL.purchaseShare);
  saveUser(db, inviter);
}
