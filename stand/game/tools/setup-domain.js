// «Подключить домен.bat»: один раз делает постоянный туннель Cloudflare на свой домен (например uwu.vaflemail.com).
// Тогда адрес игры не меняется между запусками: у игроков остаются кэш и сохранённое в Telegram, файлы идут
// быстрее, чем через временный trycloudflare. Шаги: вход в Cloudflare в браузере → туннель «uwu» → запись DNS
// на адрес → TUNNEL_ID и TUNNEL_HOST в .env. Ключ туннеля лежит в %USERPROFILE%\.cloudflared, не в проекте.
// Повторный запуск безопасен: готовые шаги пропускаются.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { readEnv, setEnv, findCloudflared } from './common.js';

const NAME = 'uwu';
const cf = findCloudflared();
if (!cf) {
  console.log('Нет cloudflared. Поставь его командой: winget install --id Cloudflare.cloudflared — и запусти снова.');
  process.exit(1);
}
const run = (args, opts = {}) => spawnSync(cf, args, { encoding: 'utf8', windowsHide: true, ...opts });
const tail = (r) => String((r.stderr || '') + (r.stdout || '')).trim().split(/\r?\n/).slice(-3).join('\n');

const env = readEnv();
const def = env.TUNNEL_HOST || 'uwu.vaflemail.com';
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const host = ((await rl.question(`Адрес игры (Enter — ${def}): `)).trim() || def)
  .replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').toLowerCase();
rl.close();
if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
  console.log('Это не похоже на адрес. Пример: uwu.vaflemail.com');
  process.exit(1);
}
const zone = host.split('.').slice(-2).join('.');

// 1. Вход: cloudflared кладёт cert.pem — разрешение управлять туннелями и DNS выбранного домена.
const CF_DIR = path.join(os.homedir(), '.cloudflared');
const cert = path.join(CF_DIR, 'cert.pem');
if (!fs.existsSync(cert)) {
  console.log(`\n1/3. Сейчас откроется браузер. Войди в Cloudflare, выбери домен ${zone} и нажми Authorize.`);
  console.log('     Не открылся — скопируй ссылку, которую покажет ниже, в браузер.\n');
  run(['tunnel', 'login'], { stdio: 'inherit' });
  if (!fs.existsSync(cert)) {
    console.log('\nВход не закончен — запусти ещё раз.');
    process.exit(1);
  }
} else console.log('1/3. Вход в Cloudflare уже есть.');

// 2. Туннель «uwu» и его ключ.
const find = () => {
  const r = run(['tunnel', 'list', '--output', 'json', '--name', NAME]);
  try { return JSON.parse(r.stdout).find((t) => t.name === NAME) || null; } catch { return null; }
};
let t = find();
if (!t) {
  console.log(`2/3. Создаю туннель «${NAME}»…`);
  const r = run(['tunnel', 'create', NAME]);
  t = find();
  if (!t) { console.log('Cloudflare не создал туннель:\n' + tail(r)); process.exit(1); }
} else console.log(`2/3. Туннель «${NAME}» уже есть.`);
const cred = path.join(CF_DIR, `${t.id}.json`);
if (!fs.existsSync(cred)) { // туннель создавали на другом компьютере или ключ удалили — забираем заново
  const r = run(['tunnel', 'token', '--cred-file', cred, t.id]);
  if (!fs.existsSync(cred)) { console.log('Не удалось получить ключ туннеля:\n' + tail(r)); process.exit(1); }
}

// 3. Запись DNS: адрес → туннель. Чужую запись не перезаписываем.
console.log(`3/3. Привязываю ${host} к туннелю…`);
const r = run(['tunnel', 'route', 'dns', t.id, host]);
if (r.status !== 0) {
  console.log('Cloudflare не дал привязать адрес:\n' + tail(r));
  console.log(`\nОбычно это значит, что на ${host} уже есть запись в DNS. Удали её в панели Cloudflare`);
  console.log('(домен → DNS → Records) или введи другой адрес, и запусти снова.');
  process.exit(1);
}

setEnv('TUNNEL_ID', t.id);
setEnv('TUNNEL_HOST', host);
console.log(`\nГотово: игра будет открываться по адресу https://${host}`);
console.log('Теперь запусти «Играть в Telegram.bat» (если он уже открыт — запусти ещё раз, прошлый закроется сам).');
console.log('Первые минуты после создания адреса Cloudflare может ещё выпускать для него сертификат — тогда подожди и запусти снова.');
