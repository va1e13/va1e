// Стенд вкладки «Ёлка»: игра на исходной точке версии 1 (та же, с которой начинали Astra 6.3 high, Dot, Opus 5.5 и Fable 5.2)
// на своей базе. Запуск из корня репозитория: node stand/start.mjs [порт]   (по умолчанию 8995)
// Первый запуск копирует stand-start.db в stand.db. Вернуть базу к исходной — остановить стенд и удалить stand/stand.db.
// Игрок — http://localhost:<порт>/?u=7471 (гильдия 77, 175 игрушек, 4 согильдийца); в браузере стенда:
//   localStorage.uwuFx = 'full'; localStorage['uwuNyLit:7471'] = '99'; localStorage['uwuNyPath:7471'] = '99999';
// Окно ивента — плитка «12 огней» на арене, вкладка «Ёлка» — четвёртая. Чья ёлка на стенде — node models/use.mjs <модель>.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = path.join(here, 'stand.db');
if (!fs.existsSync(db)) fs.copyFileSync(path.join(here, 'stand-start.db'), db);
Object.assign(process.env, {
  PORT: process.argv[2] || process.env.PORT || '8995',
  DB_PATH: db.replace(/\\/g, '/'),
  NY_PREVIEW: process.env.NY_PREVIEW || '1',
});
process.chdir(path.join(here, 'game'));
await import(pathToFileURL(path.join(here, 'game', 'tools', 'dev.js')).href);
