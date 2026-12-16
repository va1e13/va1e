// Стенд ёлки: на ёлке гильдии игрока 7471 (гильдия 77) — <игрушек>; у 7471 подарки сегодня обнулены (снова можно дарить),
// забрано ступеней — [ступеней] (по умолчанию 0). Перезагрузи игру после запуска. node stand/set-tree.mjs <игрушек> [ступеней]
// Тот же скрипт, что был у моделей, только база — stand/stand.db рядом с ним (нет её — копируется из stand-start.db).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, 'stand.db');
if (!fs.existsSync(file)) fs.copyFileSync(path.join(here, 'stand-start.db'), file);
const n = Math.max(0, Math.floor(Number(process.argv[2] ?? 175)));
const taken = Math.max(0, Math.min(4, Math.floor(Number(process.argv[3] ?? 0))));
const db = new DatabaseSync(file);
db.exec('PRAGMA busy_timeout = 5000');
const key = 'ny_tree:77';
let t = { n: 0, by: {} };
try { t = JSON.parse(db.prepare('SELECT v FROM meta WHERE k = ?').get(key)?.v || 'null') || t; } catch {}
t.n = n; t.by = { ...(t.by || {}), 7471: Math.max(t.by?.[7471] || 0, 5) };
db.prepare('INSERT OR REPLACE INTO meta (k, v) VALUES (?, ?)').run(key, JSON.stringify(t));
const u = db.prepare('SELECT data FROM users WHERE id = 7471').get();
const d = JSON.parse(u.data);
d.ny.d.gs = 0; d.ny.d.to = [];
d.ny.tree = { ...(d.ny.tree || {}), 77: taken };
db.prepare('UPDATE users SET data = ? WHERE id = 7471').run(JSON.stringify(d));
console.log(`ёлка гильдии 77: ${n} игрушек; у 7471 подарки сегодня — 0 из 3, забрано ступеней — ${taken}. Перезагрузи игру`);
