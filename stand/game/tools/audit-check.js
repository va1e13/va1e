// Проверка базы после аудита 11.11.2026 (docs/audit-2026-11-11.md): пользовался ли кто-то найденными дырами и кого
// задели ошибки. Базу открывает только на чтение и ничего в ней не меняет.
//   node tools/audit-check.js [путь к базе]      — по умолчанию DB_PATH из окружения или data/game.db
// Печатает: гостей (вход без Telegram) и кого они «пригласили»; команды и слоты, где одна карта стоит несколько раз;
// игроков с испорченными искрами или осколками; разовые наборы и пропуски, оплаченные дважды; оплаты «Блеска»
// внахлёст; расхождения покупок с журналом транзакций.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { SUB } from '../server/config.js';
import { seasonId } from '../server/game/season.js';

const file = process.argv[2] || process.env.DB_PATH || path.join(import.meta.dirname, '..', 'data', 'game.db');
const db = new DatabaseSync(file, { readOnly: true });
const GUEST_FROM = 9e11;
const show = (list, n = 20) => (list.length > n ? `${list.slice(0, n).join(', ')} … и ещё ${list.length - n}` : list.join(', '));
const say = (title, list, hint) => console.log(`${list.length ? '⚠️ ' : 'ок '} ${title}: ${list.length}${list.length ? `\n     ${show(list)}${hint ? `\n     ${hint}` : ''}` : ''}`);

console.log(`База: ${file}\n`);

// 1. Гости: вход без Telegram (до исправления был включён, пока не выключишь)
const guests = db.prepare('SELECT id, nick, referrer_id FROM users WHERE id >= ?').all(GUEST_FROM);
say('гостей (вход без Telegram)', guests.map((g) => `${g.id} ${g.nick || ''}`.trim()),
  'игра гостевым входом не пользуется: это либо давние проверки, либо чужие. С GUEST=0 или после обновления они войти не могут.');
const byInviter = new Map();
for (const g of guests) if (g.referrer_id) byInviter.set(g.referrer_id, (byInviter.get(g.referrer_id) || 0) + 1);
say('игроков, у которых в приглашённых — гости', [...byInviter.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${id} (${n})`),
  'посмотри их награды за друзей (ref.actives, ref.tiers): гостей мог завести сам игрок.');

// 2–3. По игрокам: команда и слоты, искры и осколки
const badTeam = [], badSlot = [], badIskry = [], badShards = [];
const dupe = (ids) => !Array.isArray(ids) || ids.some((x) => typeof x !== 'string') || new Set(ids).size !== ids.length;
for (const row of db.prepare('SELECT id, nick, data FROM users').iterate()) {
  let u;
  try { u = JSON.parse(row.data); } catch { badIskry.push(`${row.id} (запись не читается)`); continue; }
  const who = `${row.id} ${row.nick || ''}`.trim();
  if (u.team?.ids?.length && dupe(u.team.ids)) badTeam.push(who);
  if ((u.slots || []).some((s) => s && dupe(s.ids))) badSlot.push(who);
  if (typeof u.iskry !== 'number' || !Number.isFinite(u.iskry) || u.iskry < 0) badIskry.push(`${who} (искры: ${JSON.stringify(u.iskry)})`);
  if (Object.values(u.cards || {}).some((e) => typeof e.s !== 'number' || !Number.isFinite(e.s) || e.s < 0)) badShards.push(who);
}
say('команд, где одна карта стоит несколько раз', badTeam, 'в бой такая команда больше не идёт: игрок соберёт новую. Его кубки и награды Испытаний — на твоё решение.');
say('слотов команд с повтором карты', badSlot);
say('игроков с испорченными искрами', badIskry, 'так выглядела продажа осколков с «не числом»: искры обнулялись. Можно вернуть через админку.');
say('игроков с испорченными осколками', badShards);

// 4. Оплаты: разовый набор дважды, два пропуска в одном сезоне, «Блеск» внахлёст
const real = "charge_id NOT LIKE 'dev-%' AND refunded_at IS NULL";
const twice = db.prepare(`SELECT user_id, count(*) AS c FROM purchases WHERE pack = 'starter' AND ${real} GROUP BY user_id HAVING c > 1`).all();
say('стартовый набор оплачен дважды', twice.map((r) => `${r.user_id} (${r.c})`), 'игрок получил набор дважды; вернуть вторые звёзды — «Вернуть» в админке, но тогда выдай набор заново (возврат снимает его).');
const passes = new Map();
for (const r of db.prepare(`SELECT user_id, created_at, charge_id FROM purchases WHERE pack = 'pass' AND ${real}`).all()) {
  const k = `${r.user_id}:${seasonId(r.created_at)}`;
  passes.set(k, (passes.get(k) || 0) + 1);
}
say('премиум-пропуск оплачен дважды за сезон', [...passes.entries()].filter(([, n]) => n > 1).map(([k, n]) => `${k.split(':')[0]} (сезон ${k.split(':')[1]}, ${n})`),
  'вторая оплата ничего не дала — звёзды стоит вернуть.');
const subs = db.prepare(`SELECT p.user_id, p.created_at, t.kind FROM purchases p LEFT JOIN transactions t ON t.charge_id = p.charge_id AND t.kind IN ('payment', 'renewal')
  WHERE p.pack = 'sub' AND p.charge_id NOT LIKE 'dev-%' AND p.refunded_at IS NULL ORDER BY p.user_id, p.created_at`).all();
const overlap = new Set();
for (let i = 1; i < subs.length; i++) {
  const a = subs[i - 1], b = subs[i];
  // новая подписка (не продление) раньше, чем кончились 30 дней прошлой оплаты: до исправления остаток дней сгорал
  if (a.user_id === b.user_id && b.kind !== 'renewal' && b.created_at - a.created_at < (SUB.days - 1) * 86400e3) overlap.add(b.user_id);
}
say('«Блеск» оплачен заново при ещё не истёкшем', [...overlap], 'до исправления остаток оплаченных дней сгорал, а подписок в Telegram стало две. Дни можно вернуть в админке («Подписка „Блеск“»).');

// 5. Покупки и журнал транзакций сходятся
const noLog = db.prepare("SELECT p.charge_id FROM purchases p LEFT JOIN transactions t ON t.charge_id = p.charge_id AND t.kind IN ('payment', 'renewal', 'test') WHERE t.id IS NULL").all();
say('покупок без записи в журнале транзакций', noLog.map((r) => r.charge_id));
const refundNoLog = db.prepare("SELECT p.charge_id FROM purchases p LEFT JOIN transactions t ON t.charge_id = p.charge_id AND t.kind = 'refund' WHERE p.refunded_at IS NOT NULL AND t.id IS NULL").all();
say('возвратов без записи в журнале', refundNoLog.map((r) => r.charge_id));
const sum = db.prepare("SELECT coalesce(sum(CASE WHEN kind IN ('payment','renewal') THEN stars END), 0) AS paid, coalesce(-sum(CASE WHEN kind = 'refund' AND charge_id NOT LIKE 'dev-%' THEN stars END), 0) AS back FROM transactions").get();
console.log(`\nЗвёзды по журналу: пришло ${sum.paid}, вернули ${sum.back}, итог ${sum.paid - sum.back}. Сверь с балансом бота в Telegram.`);
db.close();
