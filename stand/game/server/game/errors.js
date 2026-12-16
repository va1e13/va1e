// Ошибки у игроков (09.11.2026). Игра сама шлёт сюда свои сбои (запрос client/error, отправка — в index.html):
// исключения JS (error), необработанные отказы промисов (promise) и неожиданные перезагрузки страницы (reload —
// так выглядит падение WebView: iPhone перезапускает игру сам). Админка показывает их по видам (admin/errors):
// что, сколько раз, у скольких игроков, на каких телефонах и экранах. Одна строка — игрок × вид ошибки (n — сколько
// раз), хранится 14 дней; от одного игрока — не больше 30 новых видов в сутки (сломанный телефон не забьёт базу).
// И ссылка «Поддержка» в настройках — чат поддержки в Telegram (SUPPORT_CHAT в config.js).

import { loadUser } from '../db.js';
import { alert, escHtml } from '../alerts.js';
import { SUPPORT_CHAT } from '../config.js';

const KEEP = 14 * 86400e3;
const PER_DAY = 30;
const KINDS = ['error', 'promise', 'reload'];
const cut = (s, n) => String(s ?? '').slice(0, n);

export function reportError(db, userId, body, now = Date.now()) {
  const kind = KINDS.includes(body?.kind) ? body.kind : 'error';
  const msg = cut(body?.msg, 300).trim() || '(без текста)';
  const src = cut(body?.src, 200);
  // вид ошибки — без версии кода в адресе файла: после обновления та же ошибка остаётся тем же видом
  const sig = cut(`${kind}|${msg}|${src.replace(/\?v=[^:\s]*/g, '')}`, 600);
  const known = db.prepare('SELECT 1 FROM client_errors WHERE user_id = ? AND sig = ?').get(userId, sig);
  if (!known && db.prepare('SELECT count(*) AS c FROM client_errors WHERE user_id = ? AND first_at > ?').get(userId, now - 86400e3).c >= PER_DAY) {
    return { saved: false };
  }
  // такого вида ещё не было ни у кого — сообщить владельцу (alerts.js; новые виды подряд — одним сообщением раз в 5 минут)
  if (!known && !db.prepare('SELECT 1 FROM client_errors WHERE sig = ? LIMIT 1').get(sig)) {
    const what = { error: 'ошибка', promise: 'ошибка в промисе', reload: 'игра перезапустилась сама — похоже на вылет' }[kind];
    const nick = loadUser(db, userId)?.nick;
    const place = cut(body?.place, 120);
    alert('client', `⚠️ <b>Новый сбой у игрока</b>: ${what}\n${escHtml(msg)}\n${place ? `где: ${escHtml(place)}\n` : ''}`
      + `${escHtml(deviceLabel(cut(body?.ua, 300), cut(body?.tg, 40)))} · ${escHtml(nick || 'без ника')} (id ${userId})\nподробности — в игре: Админка → «Ошибки у игроков»`, { every: 5 * 60e3 });
  }
  db.prepare(`INSERT INTO client_errors (user_id, sig, kind, first_at, at, n, msg, src, stack, place, ua, tg, ver)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, sig) DO UPDATE SET at = excluded.at, n = n + 1, stack = excluded.stack, place = excluded.place,
      ua = excluded.ua, tg = excluded.tg, ver = excluded.ver`)
    .run(userId, sig, kind, now, now, msg, src, cut(body?.stack, 2000), cut(body?.place, 120), cut(body?.ua, 300), cut(body?.tg, 40), cut(body?.ver, 40));
  db.prepare('DELETE FROM client_errors WHERE at < ?').run(now - KEEP);
  return { saved: true };
}

// Телефон по строке браузера: Telegram на Android дописывает модель и класс устройства (LOW / AVERAGE / HIGH)
export function deviceLabel(ua = '', tg = '') {
  let m;
  let d;
  if ((m = /Telegram-Android\/[\d.]+ \(([^;]+); Android ([\d.]+)[^)]*?(?:; (LOW|AVERAGE|HIGH))?\)/.exec(ua))) d = `${m[1].trim()}, Android ${m[2]}${m[3] ? ` (${m[3]})` : ''}`;
  else if ((m = /iPhone OS (\d+)[_.](\d+)/.exec(ua))) d = `iPhone, iOS ${m[1]}.${m[2]}`;
  else if ((m = /iPad.*? OS (\d+)[_.](\d+)/.exec(ua))) d = `iPad, iOS ${m[1]}.${m[2]}`;
  else if ((m = /Android ([\d.]+)(?:; ([^;)]+?))?(?: Build|\)|;)/.exec(ua))) d = `Android ${m[1]}${m[2] && m[2] !== 'K' && m[2] !== 'wv' ? `, ${m[2].trim()}` : ''}`;
  else if (/Windows/.test(ua)) d = 'Windows';
  else if (/Mac OS X/.test(ua)) d = 'Mac';
  else if (/Linux/.test(ua)) d = 'Linux';
  else d = 'неизвестно';
  const app = { ios: 'Telegram iOS', android: 'Telegram Android', tdesktop: 'Telegram Desktop', macos: 'Telegram macOS', weba: 'Telegram Web', webk: 'Telegram Web' }[String(tg).split(' ')[0]];
  return app ? `${d} · ${app}` : d;
}

const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, c]) => ({ k, n: c }));

// Для админки: виды ошибок за days дней, свежие сверху
export function errorGroups(db, now = Date.now(), days = 7) {
  const rows = db.prepare(`SELECT e.*, u.nick FROM client_errors e LEFT JOIN users u ON u.id = e.user_id
    WHERE e.at > ? ORDER BY e.at DESC`).all(now - days * 86400e3);
  const groups = new Map();
  for (const r of rows) {
    let g = groups.get(r.sig);
    if (!g) {
      g = { kind: r.kind, msg: r.msg, src: r.src, stack: r.stack, ver: r.ver, last: r.at, n: 0, players: [], devices: new Map(), places: new Map() };
      groups.set(r.sig, g);
    }
    const dev = deviceLabel(r.ua, r.tg);
    g.n += r.n;
    g.players.push({ id: r.user_id, nick: r.nick || null, n: r.n, at: r.at, device: dev, place: r.place });
    g.devices.set(dev, (g.devices.get(dev) || 0) + r.n);
    if (r.place) g.places.set(r.place, (g.places.get(r.place) || 0) + r.n);
  }
  return [...groups.values()].slice(0, 50).map((g) => ({
    kind: g.kind, msg: g.msg, src: g.src, stack: g.stack, ver: g.ver, last: g.last, n: g.n,
    users: g.players.length, players: g.players.slice(0, 10), devices: top(g.devices, 3), places: top(g.places, 3),
  }));
}

// «Поддержка» в настройках и в командах бота: SUPPORT в .env (@ник или t.me-ссылка), иначе SUPPORT_CHAT из config.js
// (с 21.11.2026 — @perekusnik), а если и он пуст — @ник владельца (OWNER_ID) из его профиля в игре. chat — для тестов
export function supportLink(db, env, chat = SUPPORT_CHAT) {
  let name = String(env.SUPPORT || chat || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '');
  if (!name && Number(env.OWNER_ID)) name = loadUser(db, Number(env.OWNER_ID))?.tg?.username || '';
  return /^[A-Za-z0-9_]{4,32}$/.test(name) ? `https://t.me/${name}` : null;
}
