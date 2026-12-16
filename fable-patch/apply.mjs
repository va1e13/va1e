// Ставит ёлку Fable 5.2 на базу версии 1. Запуск: node apply.mjs <папка game/public>
// Меняет два файла, оба куска — по якорям, с проверкой номеров строк базы:
//   newyear.js — строки 1100–1153 (от «// ---------- ёлка гильдии ----------» до конца treeClaim()) -> newyear.tree.js
//   skin.css   — строки 11018–11044 (от «/* ---------- ёлка гильдии ---------- */» до «.ny-given svg {…}») -> skin.tree.css
// i18n-en.js и sound.js не меняются: новых строк и звуков нет. Окончания строк файла (LF или CRLF) сохраняются.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pub = process.argv[2];
const force = process.argv.includes('--force');
if (!pub) { console.error('node apply.mjs <папка game/public> [--force]'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));

function swap(file, piece, isStart, isEnd, first, last, done) {
  const p = path.join(pub, file), src = fs.readFileSync(p, 'utf8'), eol = src.includes('\r\n') ? '\r\n' : '\n';
  if (src.includes(done)) { console.log(`${file}: уже поставлено, пропускаю`); return; }
  const lines = src.split(/\r?\n/);
  const a = lines.findIndex(isStart), b = isEnd(lines, a);
  if (a < 0 || b < a) throw new Error(`${file}: не нашёл якоря куска`);
  const ok = a + 1 === first && b + 1 === last;
  console.log(`${file}: заменяю строки ${a + 1}–${b + 1} (${b - a + 1} шт.)${ok ? '' : ` — в базе версии 1 это ${first}–${last}`}`);
  if (!ok && !force) throw new Error(`${file}: строки не совпали с базой версии 1; если файл верный — добавь --force`);
  const add = fs.readFileSync(path.join(here, piece), 'utf8').replace(/\r?\n$/, '').split(/\r?\n/);
  lines.splice(a, b - a + 1, ...add);
  fs.writeFileSync(p, lines.join(eol));
  console.log(`${file}: готово, +${add.length} строк вместо ${b - a + 1}`);
}

swap('newyear.js', 'newyear.tree.js',
  (l) => /^\s*\/\/ -{4,} ёлка гильдии -{4,}\s*$/.test(l),
  (lines, a) => { const c = lines.findIndex((l, i) => i > a && /async function treeClaim\(\)/.test(l)); return c < 0 ? -1 : lines.findIndex((l, i) => i > c && /^ {2}\}\s*$/.test(l)); },
  1100, 1153, 'const TR_SEATS');
swap('skin.css', 'skin.tree.css',
  (l) => /^\/\* -{4,} ёлка гильдии -{4,} \*\/\s*$/.test(l),
  (lines, a) => lines.findIndex((l, i) => i > a && /^\.ny-given svg \{/.test(l)),
  11018, 11044, '@keyframes nyTrPop');
