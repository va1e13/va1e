// Поставить на стенд ёлку модели: node models/use.mjs <модель>   ·   вернуть исходную вкладку: node models/use.mjs base
// Копирует файлы модели (newyear.js, skin.css, i18n-en.js, sound.js — какие есть в её папке) в stand/game/public,
// недостающие — из models/base (исходная точка версии 1). Меняются только файлы клиента: сервер не перезапускать,
// достаточно перезагрузить страницу игры.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, '..', 'stand', 'game', 'public');
const FILES = ['newyear.js', 'skin.css', 'i18n-en.js', 'sound.js'];
const models = fs.readdirSync(here, { withFileTypes: true })
  .filter((d) => d.isDirectory() && FILES.some((f) => fs.existsSync(path.join(here, d.name, f))))
  .map((d) => d.name).sort();
const name = process.argv[2];
if (!name || !models.includes(name)) {
  console.log(`node models/use.mjs <${models.join(' | ')}>`);
  process.exit(name ? 1 : 0);
}
for (const f of FILES) {
  const own = path.join(here, name, f);
  fs.copyFileSync(fs.existsSync(own) ? own : path.join(here, 'base', f), path.join(pub, f));
}
const mine = FILES.filter((f) => name !== 'base' && fs.existsSync(path.join(here, name, f)));
console.log(`на стенде — ${name}${mine.length ? ` (${mine.join(', ')})` : ''}; перезагрузи страницу игры`);
