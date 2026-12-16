// Аналитика для админки (вкладка «Игроки», запрос admin/stats) и утренняя сводка владельцу (09.11.2026).
//
// Что пишем (таблицы — в db.js):
//   activity (user_id, day)        — в какие дни игрок заходил (день по Москве); одна строка на игрока в день
//   milestones (user_id, kind, at)  — первый раз сделал шаг: start (зашёл впервые), pull (первая крутка), battle (первый бой),
//                                    tutorial (прошёл обучение), skip (пропустил его), battle5 (пять боёв),
//                                    island1…island7 (дошёл до острова), pay (первая настоящая покупка)
// Шаг пишется один раз (PRIMARY KEY), повтор ничего не меняет. Игроков из старой базы досчитывает backfillAnalytics по
// тому, что о них известно (день регистрации и последнего входа, бои, острова, покупки) — их удержание неполное.
// Гости из браузера (id ≥ 9e11) в счёт не идут.

import { dayKey } from '../config.js';
import { getMeta, setMeta, tx } from '../db.js';

const GUEST = 9e11;
const DAY = 86400e3;
const seenBy = new WeakMap(); // база → «игрок:день», уже записанные: второй запрос за день базу не трогает
const MSK_DAY = "date((created_at + 10800000) / 1000, 'unixepoch')"; // день регистрации по Москве — как dayKey

// true — день записан впервые (титул «Старожил» пересчитывает по этому дни в игре, api.js)
export function trackDay(db, userId, now = Date.now()) {
  if (userId >= GUEST) return false;
  const key = `${userId}:${dayKey(now)}`;
  let seen = seenBy.get(db);
  if (!seen) seenBy.set(db, (seen = new Set()));
  if (seen.has(key)) return false;
  if (seen.size > 50000) seen.clear();
  seen.add(key);
  return db.prepare('INSERT OR IGNORE INTO activity (user_id, day) VALUES (?, ?)').run(userId, dayKey(now)).changes > 0;
}

export function milestone(db, userId, kind, now = Date.now()) {
  if (!db || userId >= GUEST) return;
  db.prepare('INSERT OR IGNORE INTO milestones (user_id, kind, at) VALUES (?, ?, ?)').run(userId, kind, now);
}

// Один раз для старой базы: что известно о прошлых игроках
export function backfillAnalytics(db) {
  if (getMeta(db, 'analytics_backfill')) return 0;
  const rows = db.prepare('SELECT id, created_at, last_seen, data FROM users WHERE id < ?').all(GUEST);
  const pay = new Map(db.prepare("SELECT user_id, min(created_at) AS at FROM purchases WHERE charge_id NOT LIKE 'dev-%' GROUP BY user_id").all().map((r) => [r.user_id, r.at]));
  tx(db, () => {
    const act = db.prepare('INSERT OR IGNORE INTO activity (user_id, day) VALUES (?, ?)');
    const ms = db.prepare('INSERT OR IGNORE INTO milestones (user_id, kind, at) VALUES (?, ?, ?)');
    for (const r of rows) {
      let d = {};
      try { d = JSON.parse(r.data); } catch {}
      act.run(r.id, dayKey(r.created_at));
      act.run(r.id, dayKey(r.last_seen));
      ms.run(r.id, 'start', r.created_at);
      const st = d.stats || {};
      // крутил: счётчики гаранта сдвинулись или карт больше стартовых пяти (их дают при входе)
      const pity = Object.values(d.pity || {}).some((x) => x && (x.e || x.l || x.m));
      if (pity || Object.values(d.cards || {}).filter((c) => c.s > 0 || c.u).length > 5) ms.run(r.id, 'pull', r.created_at);
      if (st.battles >= 1) ms.run(r.id, 'battle', r.created_at);
      if (st.battles >= 5) ms.run(r.id, 'battle5', r.created_at);
      if (d.tutorial?.rewarded) ms.run(r.id, 'tutorial', r.created_at);
      else if (d.tutorial?.done) ms.run(r.id, 'skip', r.created_at);
      for (let k = 1; k <= (st.island || 0); k++) ms.run(r.id, `island${k}`, r.created_at);
      if (pay.has(r.id)) ms.run(r.id, 'pay', pay.get(r.id));
    }
  });
  setMeta(db, 'analytics_backfill', String(Date.now()));
  return rows.length;
}

// Воронка новичка: доля от зашедших (и от предыдущего шага)
const FUNNEL = [
  ['start', 'Зашли в игру'], ['pull', 'Первая крутка'], ['battle', 'Первый бой'], ['tutorial', 'Прошли обучение'],
  ['battle5', 'Пять боёв'], ['island1', 'Остров «Пляжный»'], ['pay', 'Первая покупка'],
];

export function statsView(db, now = Date.now(), { days = 14, funnelDays = 30 } = {}) {
  const today = dayKey(now);
  const dayN = (k) => dayKey(now - k * DAY);
  const one = (sql, ...a) => db.prepare(sql).get(...a)?.c ?? 0;
  const players = one('SELECT count(*) AS c FROM users WHERE id < ?', GUEST);
  const active = (from) => one('SELECT count(DISTINCT user_id) AS c FROM activity WHERE day >= ? AND user_id < ?', from, GUEST);
  const newSince = (from) => one(`SELECT count(*) AS c FROM users WHERE id < ? AND ${MSK_DAY} >= ?`, GUEST, from);
  const overview = {
    players, newToday: newSince(today), new7: newSince(dayN(6)),
    dau: active(today), wau: active(dayN(6)), mau: active(dayN(29)),
  };

  // удержание по дням регистрации: сколько из пришедших в день D заходили в D+1, D+3, D+7
  const from = dayN(days - 1);
  const size = new Map(db.prepare(`SELECT ${MSK_DAY} AS d, count(*) AS c FROM users WHERE id < ? AND ${MSK_DAY} >= ? GROUP BY d`).all(GUEST, from).map((r) => [r.d, r.c]));
  const back = db.prepare(`SELECT ${MSK_DAY} AS d, CAST(julianday(a.day) - julianday(${MSK_DAY}) AS INTEGER) AS off, count(*) AS c
    FROM users u JOIN activity a ON a.user_id = u.id WHERE u.id < ? AND ${MSK_DAY} >= ? GROUP BY d, off`).all(GUEST, from);
  const backOf = new Map(back.map((r) => [`${r.d}:${r.off}`, r.c]));
  const cohorts = [];
  for (let k = days - 1; k >= 0; k--) {
    const d = dayN(k), n = size.get(d) || 0;
    const r = (off) => (k >= off ? (n ? (backOf.get(`${d}:${off}`) || 0) / n : 0) : null); // null — этот день ещё не наступил
    cohorts.push({ day: d, n, d1: r(1), d3: r(3), d7: r(7) });
  }
  const avg = (key) => {
    const list = cohorts.filter((c) => c[key] !== null && c.n > 0);
    const n = list.reduce((s, c) => s + c.n, 0);
    return n ? list.reduce((s, c) => s + c[key] * c.n, 0) / n : null;
  };
  const retention = { cohorts, d1: avg('d1'), d3: avg('d3'), d7: avg('d7') };

  // воронка игроков, пришедших за funnelDays дней
  const since = now - funnelDays * DAY;
  const cnt = new Map(db.prepare('SELECT m.kind, count(*) AS c FROM milestones m JOIN users u ON u.id = m.user_id WHERE u.created_at >= ? AND u.id < ? GROUP BY m.kind')
    .all(since, GUEST).map((r) => [r.kind, r.c]));
  const base = cnt.get('start') || 0;
  let prev = base;
  const funnel = FUNNEL.map(([kind, label]) => {
    const n = cnt.get(kind) || 0;
    const row = { kind, label, n, ofStart: base ? n / base : 0, ofPrev: prev ? n / prev : 0 };
    prev = n;
    return row;
  });
  const skipped = cnt.get('skip') || 0;

  // оплаты по журналу транзакций (тестовые не в счёт)
  const sum = (t0) => db.prepare("SELECT coalesce(sum(CASE WHEN kind IN ('payment', 'renewal') THEN stars ELSE 0 END), 0) AS income, "
    + "coalesce(sum(CASE WHEN kind = 'refund' AND charge_id NOT LIKE 'dev-%' THEN -stars ELSE 0 END), 0) AS refunds, "
    + "count(DISTINCT CASE WHEN kind IN ('payment', 'renewal') THEN user_id END) AS payers FROM transactions WHERE date >= ?").get(t0);
  const all = sum(0), m30 = sum(now - 30 * DAY), d7 = sum(now - 7 * DAY);
  const payers = all.payers;
  const payments = {
    payers, conversion: players ? payers / players : 0,
    net30: m30.income - m30.refunds, net7: d7.income - d7.refunds, netAll: all.income - all.refunds,
    arppu: payers ? Math.round((all.income - all.refunds) / payers) : 0,
  };
  return { now, today, overview, retention, funnel, skipped, funnelDays, payments };
}

// Утренняя сводка владельцу (index.js шлёт в 10:00 по Москве через alerts.js): вчерашний день
export function digestText(db, now = Date.now()) {
  const y = dayKey(now - DAY), yy = dayKey(now - 2 * DAY);
  const one = (sql, ...a) => db.prepare(sql).get(...a)?.c ?? 0;
  const fresh = one(`SELECT count(*) AS c FROM users WHERE id < ? AND ${MSK_DAY} = ?`, GUEST, y);
  const dau = one('SELECT count(*) AS c FROM activity WHERE day = ? AND user_id < ?', y, GUEST);
  const cohort = one(`SELECT count(*) AS c FROM users WHERE id < ? AND ${MSK_DAY} = ?`, GUEST, yy);
  const back = one(`SELECT count(*) AS c FROM users u JOIN activity a ON a.user_id = u.id AND a.day = ? WHERE u.id < ? AND ${MSK_DAY} = ?`, y, GUEST, yy);
  const start = Date.parse(`${y}T00:00:00+03:00`), end = start + DAY;
  const pay = db.prepare("SELECT count(*) AS n, coalesce(sum(stars), 0) AS stars, count(DISTINCT user_id) AS payers FROM transactions WHERE kind IN ('payment', 'renewal') AND date >= ? AND date < ?").get(start, end);
  const refunds = db.prepare("SELECT coalesce(sum(-stars), 0) AS s FROM transactions WHERE kind = 'refund' AND charge_id NOT LIKE 'dev-%' AND date >= ? AND date < ?").get(start, end).s;
  // оплата деньгами (game/money.js, 20.11.2026): рубли и доллары за вычетом возвратов, тестовые не в счёт
  const money = db.prepare(`SELECT currency, coalesce(sum(CASE WHEN kind IN ('payment', 'refund') THEN amount END), 0) AS net
    FROM transactions WHERE currency IS NOT NULL AND date >= ? AND date < ? GROUP BY currency`).all(start, end)
    .filter((r) => r.net).map((r) => (r.currency === 'USD' ? `$${(r.net / 100).toFixed(2)}` : `${Math.round(r.net / 100).toLocaleString('ru-RU')} ₽`));
  const errs = one('SELECT count(DISTINCT sig) AS c FROM client_errors WHERE at >= ? AND at < ?', start, end);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  const [yyyy, mm, dd] = y.split('-');
  return `📊 <b>Сводка за ${dd}.${mm}</b>\n`
    + `новых игроков: ${fresh} · заходили: ${dau}\n`
    + `вернулись на следующий день (пришедшие ${yy.slice(8)}.${yy.slice(5, 7)}): ${back} из ${cohort} — ${pct(back, cohort)}\n`
    + `покупок: ${pay.n} на ${pay.stars} ⭐${money.length ? ` и ${money.join(' + ')}` : ''} у ${pay.payers} ${pay.payers === 1 ? 'игрока' : 'игроков'}${refunds ? ` · возвраты ${refunds} ⭐` : ''}\n`
    + `видов сбоев у игроков: ${errs}\n`
    + 'подробно — в игре: Админка → «Игроки»';
}

// ---------- Рекламные ссылки (24.11.2026) ----------
// Хозяин игры: «сделай ссылку с проверкой переходов для конкретного бота у которого будем брать рассылку». Ссылка —
// https://t.me/<бот>?start=ad_<код> (или ссылка на игру со startapp=ad_<код>); код — латиница, цифры и «_», до 24 знаков,
// регистр не важен. Новый код правки кода не требует: любой ad_<код> считается отдельно (adStats). Пост с кнопкой на такую
// ссылку бот присылает админу — admin-panel.js adPost.
const AD_RE = /^ad_([A-Za-z0-9_]{1,24})$/;
const AD_CODE = /^[a-z0-9_]{1,24}$/;
export const adCode = (payload) => { const m = AD_RE.exec(String(payload ?? '')); return m ? m[1].toLowerCase() : null; };
const adSeen = new WeakMap(); // база → «игрок:код:день» входов в игру по ссылке у прежних игроков: раз в день, а не на каждый запрос
export const AD_PER_USER = 20; // разных кодов на одного человека — дальше не пишем: перебор /start ad_… не раздует статистику

// Нажатие «Старт» по рекламной ссылке (бот, index.js) или вход по ней в игру: строка в ad_starts. Если игрока ещё нет —
// метка pendsrc: при создании игрока (adJoin) он запишется пришедшим по этому коду (последний код до первого входа).
export function adStart(db, userId, code, now = Date.now()) {
  if (!db || !code || !AD_CODE.test(code) || !Number.isSafeInteger(userId) || userId <= 0 || userId >= GUEST) return false;
  if (!db.prepare('SELECT 1 AS x FROM ad_starts WHERE code = ? AND user_id = ?').get(code, userId)
    && db.prepare('SELECT count(*) AS c FROM ad_starts WHERE user_id = ?').get(userId).c >= AD_PER_USER) return false;
  const was = db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(userId) ? 1 : 0;
  db.prepare(`INSERT INTO ad_starts (code, user_id, first_at, last_at, n, was_player) VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT (code, user_id) DO UPDATE SET last_at = excluded.last_at, n = n + 1`).run(code, userId, now, now, was);
  if (!was) setMeta(db, `pendsrc:${userId}`, code);
  return true;
}

// Игрок создан (api.js getOrCreate): по какой рекламной ссылке пришёл — startapp=ad_<код> сразу в игру (это и переход)
// или метка от бота. Одна строка на игрока; не по ссылке — null.
export function adJoin(db, userId, startParam, now = Date.now()) {
  if (!db || userId >= GUEST) return null;
  const direct = adCode(startParam);
  if (direct && adOnce(db, userId, direct, now)) adStart(db, userId, direct, now);
  const pend = getMeta(db, `pendsrc:${userId}`);
  if (pend) setMeta(db, `pendsrc:${userId}`, '');
  const code = direct || (pend && AD_CODE.test(pend) ? pend : null);
  if (code) db.prepare('INSERT OR IGNORE INTO ad_players (user_id, code, at) VALUES (?, ?, ?)').run(userId, code, now);
  return code;
}

// Прежний игрок открыл игру по ссылке со startapp=ad_<код>: переход, но не чаще раза в день — start_param приходит
// с каждым запросом, пока игра открыта
export function adOpen(db, userId, startParam, now = Date.now()) {
  const code = adCode(startParam);
  if (!code || userId >= GUEST || !adOnce(db, userId, code, now)) return false;
  return adStart(db, userId, code, now);
}
// вход по ссылке со startapp этого игрока с этим кодом сегодня ещё не записан (кэш в памяти — как у trackDay)
function adOnce(db, userId, code, now) {
  const key = `${userId}:${code}:${dayKey(now)}`;
  let seen = adSeen.get(db);
  if (!seen) adSeen.set(db, (seen = new Set()));
  if (seen.has(key)) return false;
  if (seen.size > 20000) seen.clear();
  seen.add(key);
  return true;
}

// Статистика по кодам (админка «Игроки», admin/stats). users — сколько человек нажали «Старт» по ссылке (presses — сколько
// раз всего), fresh — из них не было в игре; joined — пришли в игру по ней новыми; дальше — их первые шаги (milestones:
// tutorial — прошли обучение, skip — пропустили, battle — первый бой, battle5 — пять боёв, pay — первая покупка) и
// active7 — заходили за 7 дней. Свежие ссылки — первыми.
export function adStats(db, now = Date.now()) {
  const by = new Map();
  const row = (code) => {
    if (!by.has(code)) by.set(code, { code, users: 0, presses: 0, fresh: 0, first: null, last: null, joined: 0, tutorial: 0, skip: 0, battle: 0, battle5: 0, pay: 0, active7: 0 });
    return by.get(code);
  };
  for (const r of db.prepare(`SELECT code, count(*) AS users, sum(n) AS presses, sum(CASE WHEN was_player = 0 THEN 1 ELSE 0 END) AS fresh,
    min(first_at) AS first, max(last_at) AS last FROM ad_starts GROUP BY code`).all()) Object.assign(row(r.code), r);
  for (const r of db.prepare('SELECT code, count(*) AS c, max(at) AS last FROM ad_players GROUP BY code').all()) {
    const x = row(r.code);
    x.joined = r.c;
    x.last = Math.max(x.last || 0, r.last);
  }
  for (const r of db.prepare(`SELECT p.code, m.kind, count(*) AS c FROM ad_players p JOIN milestones m ON m.user_id = p.user_id
    WHERE m.kind IN ('tutorial', 'skip', 'battle', 'battle5', 'pay') GROUP BY p.code, m.kind`).all()) row(r.code)[r.kind] = r.c;
  for (const r of db.prepare(`SELECT p.code, count(DISTINCT a.user_id) AS c FROM ad_players p JOIN activity a ON a.user_id = p.user_id
    WHERE a.day >= ? GROUP BY p.code`).all(dayKey(now - 6 * DAY))) row(r.code).active7 = r.c;
  return [...by.values()].sort((a, b) => (b.last || 0) - (a.last || 0));
}
